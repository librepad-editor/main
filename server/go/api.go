package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"regexp"
	"strings"
	"time"

	_ "github.com/go-sql-driver/mysql"
	_ "github.com/lib/pq"
	_ "modernc.org/sqlite"
)

const (
	StatusActive   = 1
	StatusResolved = 2
	StatusDeleted  = 3
)

type Comment struct {
	ID             int64   `json:"id"`
	ConversationID string  `json:"conversationId"`
	ParentID       *int64  `json:"parentId"`
	UserID         int64   `json:"userId"`
	AuthorName     *string `json:"authorName"`
	Content        string  `json:"content"`
	Status         int     `json:"status"`
	CreatedAt      string  `json:"createdAt"`
	UpdatedAt      *string `json:"updatedAt"`
}

type Conversation struct {
	ID             int64     `json:"id"`
	ConversationID string    `json:"conversationId"`
	DocumentID     *string   `json:"documentId"`
	SelectedText   string    `json:"selectedText"`
	Status         int       `json:"status"`
	CreatedBy      int64     `json:"createdBy"`
	CreatedAt      string    `json:"createdAt"`
	ResolvedAt     *string   `json:"resolvedAt"`
	Comments       []Comment `json:"comments"`
}

type Envelope struct {
	Success bool        `json:"success"`
	Data    interface{} `json:"data"`
	Error   *string     `json:"error"`
}

func driverName() string {
	d := strings.ToLower(os.Getenv("LIBREPAD_DB_DRIVER"))
	if d == "" {
		d = "sqlite"
	}
	return d
}

func openDB() (*sql.DB, string, error) {
	d := driverName()
	var db *sql.DB
	var err error
	switch d {
	case "mysql":
		dsn := os.Getenv("LIBREPAD_MYSQL_DSN")
		if dsn == "" {
			dsn = fmt.Sprintf("%s:%s@tcp(%s:%s)/%s?charset=utf8mb4&parseTime=true", env("LIBREPAD_DB_USER", "root"), os.Getenv("LIBREPAD_DB_PASS"), env("LIBREPAD_DB_HOST", "127.0.0.1"), env("LIBREPAD_DB_PORT", "3306"), env("LIBREPAD_DB_NAME", "librepad"))
		}
		db, err = sql.Open("mysql", dsn)
	case "postgres":
		dsn := os.Getenv("LIBREPAD_POSTGRES_DSN")
		if dsn == "" {
			dsn = fmt.Sprintf("host=%s port=%s user=%s password=%s dbname=%s sslmode=disable", env("LIBREPAD_DB_HOST", "127.0.0.1"), env("LIBREPAD_DB_PORT", "5432"), env("LIBREPAD_DB_USER", "postgres"), os.Getenv("LIBREPAD_DB_PASS"), env("LIBREPAD_DB_NAME", "librepad"))
		}
		db, err = sql.Open("postgres", dsn)
	default:
		path := env("LIBREPAD_SQLITE_PATH", "librepad.sqlite")
		db, err = sql.Open("sqlite", path)
		d = "sqlite"
	}
	if err != nil {
		return nil, d, err
	}
	return db, d, bootstrap(db, d)
}

func env(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func rebind(driver, query string) string {
	if driver != "postgres" {
		return query
	}
	i := 0
	re := regexp.MustCompile(`\?`)
	return re.ReplaceAllStringFunc(query, func(string) string {
		i++
		return fmt.Sprintf("$%d", i)
	})
}

func execDB(db *sql.DB, query string, args ...interface{}) (sql.Result, error) {
	return db.Exec(rebind(driverName(), query), args...)
}

func queryDB(db *sql.DB, query string, args ...interface{}) (*sql.Rows, error) {
	return db.Query(rebind(driverName(), query), args...)
}

func queryRowDB(db *sql.DB, query string, args ...interface{}) *sql.Row {
	return db.QueryRow(rebind(driverName(), query), args...)
}

func bootstrap(db *sql.DB, driver string) error {
	if os.Getenv("LIBREPAD_AUTO_MIGRATE") == "0" {
		return nil
	}
	if driver == "sqlite" {
		_, err := execDB(db, `CREATE TABLE IF NOT EXISTS librepad_conversations (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			conversation_id TEXT NOT NULL UNIQUE,
			document_id TEXT NULL,
			selected_text TEXT NOT NULL DEFAULT '',
			status INTEGER NOT NULL DEFAULT 1,
			created_by INTEGER NOT NULL DEFAULT 0,
			created_at TEXT NOT NULL,
			updated_at TEXT NULL,
			resolved_at TEXT NULL,
			deleted_at TEXT NULL
		);
		CREATE INDEX IF NOT EXISTS idx_lp_conversations_document ON librepad_conversations(document_id);
		CREATE TABLE IF NOT EXISTS librepad_comments (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			comment_uid TEXT NOT NULL UNIQUE,
			conversation_id TEXT NOT NULL,
			parent_id INTEGER NULL,
			user_id INTEGER NOT NULL DEFAULT 0,
			author_name TEXT NULL,
			content TEXT NOT NULL,
			status INTEGER NOT NULL DEFAULT 1,
			created_at TEXT NOT NULL,
			updated_at TEXT NULL
		);
		CREATE INDEX IF NOT EXISTS idx_lp_comments_conversation ON librepad_comments(conversation_id);`)
		_, _ = db.Exec("ALTER TABLE librepad_comments ADD COLUMN author_name TEXT NULL")
		return err
	}
	autoInc := "BIGSERIAL PRIMARY KEY"
	textType := "TEXT"
	if driver == "mysql" {
		autoInc = "BIGINT AUTO_INCREMENT PRIMARY KEY"
		textType = "LONGTEXT"
	}
	_, err := execDB(db, fmt.Sprintf(`CREATE TABLE IF NOT EXISTS librepad_conversations (
		id %s, conversation_id VARCHAR(80) NOT NULL UNIQUE, document_id VARCHAR(191) NULL,
		selected_text %s NOT NULL, status INTEGER NOT NULL DEFAULT 1, created_by BIGINT NOT NULL DEFAULT 0,
		created_at VARCHAR(32) NOT NULL, updated_at VARCHAR(32) NULL, resolved_at VARCHAR(32) NULL, deleted_at VARCHAR(32) NULL
	);`, autoInc, textType))
	if err != nil {
		return err
	}
	_, err = execDB(db, fmt.Sprintf(`CREATE TABLE IF NOT EXISTS librepad_comments (
		id %s, comment_uid VARCHAR(80) NOT NULL UNIQUE, conversation_id VARCHAR(80) NOT NULL,
		parent_id BIGINT NULL, user_id BIGINT NOT NULL DEFAULT 0, author_name VARCHAR(191) NULL, content %s NOT NULL,
		status INTEGER NOT NULL DEFAULT 1, created_at VARCHAR(32) NOT NULL, updated_at VARCHAR(32) NULL
	);`, autoInc, textType))
	if err != nil {
		return err
	}
	_, _ = execDB(db, "ALTER TABLE librepad_comments ADD COLUMN author_name VARCHAR(191) NULL")
	return nil
}

func writeJSON(w http.ResponseWriter, status int, success bool, data interface{}, errText string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.WriteHeader(status)
	var e *string
	if errText != "" {
		e = &errText
	}
	_ = json.NewEncoder(w).Encode(Envelope{Success: success, Data: data, Error: e})
}

func requestData(r *http.Request) map[string]interface{} {
	data := map[string]interface{}{}
	for k, v := range r.URL.Query() {
		if len(v) > 0 {
			data[k] = v[0]
		}
	}
	if strings.Contains(r.Header.Get("Content-Type"), "application/json") {
		_ = json.NewDecoder(r.Body).Decode(&data)
	} else {
		_ = r.ParseForm()
		for k, v := range r.PostForm {
			if len(v) > 0 {
				data[k] = v[0]
			}
		}
	}
	return data
}

func s(data map[string]interface{}, key string) string {
	if v, ok := data[key]; ok && v != nil {
		return strings.TrimSpace(fmt.Sprint(v))
	}
	return ""
}
func i64(data map[string]interface{}, key string) int64 {
	var n int64
	fmt.Sscan(s(data, key), &n)
	return n
}
func nowSQL() string {
	// SQL-friendly UTC datetime for MySQL DATETIME / PostgreSQL TIMESTAMP.
	// API responses are converted back to ISO UTC by dateForClient().
	return time.Now().UTC().Format("2006-01-02 15:04:05")
}
func dateForClient(value string) string {
	s := strings.TrimSpace(value)
	if s == "" {
		return s
	}
	if strings.HasSuffix(strings.ToUpper(s), "Z") {
		return s
	}
	if strings.Contains(s, " ") {
		s = strings.Replace(s, " ", "T", 1)
	}
	if strings.Contains(s, "T") {
		timePart := s[strings.Index(s, "T")+1:]
		if !strings.Contains(timePart, "+") && !strings.Contains(timePart, "-") {
			return s + "Z"
		}
	}
	return s
}
func uid(prefix string) string {
	return prefix + "_" + strings.ReplaceAll(time.Now().Format("20060102150405.000000000"), ".", "")
}

func ensureConversation(db *sql.DB, conversationID, documentID, selectedText string, userID int64) error {
	var id int64
	err := queryRowDB(db, "SELECT id FROM librepad_conversations WHERE conversation_id = ?", conversationID).Scan(&id)
	if err == nil {
		return nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	_, err = execDB(db, "INSERT INTO librepad_conversations(conversation_id, document_id, selected_text, status, created_by, created_at) VALUES(?,?,?,?,?,?)", conversationID, nullable(documentID), selectedText, StatusActive, userID, nowSQL())
	return err
}

func nullable(v string) interface{} {
	if v == "" {
		return nil
	}
	return v
}

func cleanUserName(value string) interface{} {
	name := strings.TrimSpace(value)
	if name == "" {
		return nil
	}
	if len(name) > 160 {
		name = name[:160]
	}
	return name
}

func insertComment(db *sql.DB, conversationID string, parentID int64, userID int64, userName string, content string) error {
	var parent interface{}
	if parentID > 0 {
		parent = parentID
	}
	_, err := execDB(db, "INSERT INTO librepad_comments(comment_uid, conversation_id, parent_id, user_id, author_name, content, status, created_at) VALUES(?,?,?,?,?,?,?,?)", uid("comment"), conversationID, parent, userID, cleanUserName(userName), content, StatusActive, nowSQL())
	return err
}

func conversationPayload(db *sql.DB, conversationID string) (*Conversation, error) {
	row := queryRowDB(db, "SELECT id, conversation_id, document_id, selected_text, status, created_by, created_at, resolved_at FROM librepad_conversations WHERE conversation_id = ?", conversationID)
	var c Conversation
	var doc, resolved sql.NullString
	if err := row.Scan(&c.ID, &c.ConversationID, &doc, &c.SelectedText, &c.Status, &c.CreatedBy, &c.CreatedAt, &resolved); err != nil {
		return nil, err
	}
	c.CreatedAt = dateForClient(c.CreatedAt)
	if doc.Valid {
		c.DocumentID = &doc.String
	}
	if resolved.Valid {
		v := dateForClient(resolved.String)
		c.ResolvedAt = &v
	}
	rows, err := queryDB(db, "SELECT id, conversation_id, parent_id, user_id, author_name, content, status, created_at, updated_at FROM librepad_comments WHERE conversation_id = ? ORDER BY created_at ASC, id ASC", conversationID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var cm Comment
		var parent sql.NullInt64
		var updated sql.NullString
		var author sql.NullString
		if err := rows.Scan(&cm.ID, &cm.ConversationID, &parent, &cm.UserID, &author, &cm.Content, &cm.Status, &cm.CreatedAt, &updated); err != nil {
			return nil, err
		}
		cm.CreatedAt = dateForClient(cm.CreatedAt)
		if parent.Valid {
			cm.ParentID = &parent.Int64
		}
		if author.Valid {
			cm.AuthorName = &author.String
		}
		if updated.Valid {
			v := dateForClient(updated.String)
			cm.UpdatedAt = &v
		}
		c.Comments = append(c.Comments, cm)
	}
	if c.Comments == nil {
		c.Comments = []Comment{}
	}
	return &c, nil
}

func RegisterAPI(mux *http.ServeMux, db *sql.DB, driver string) {
	mux.HandleFunc("/api.php", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodOptions {
			writeJSON(w, 200, true, map[string]bool{"ok": true}, "")
			return
		}
		data := requestData(r)
		action := s(data, "action")
		if action == "health" {
			writeJSON(w, 200, true, map[string]interface{}{"ok": true, "backend": "go", "driver": driver, "model": "conversation-with-comments"}, "")
			return
		}
		switch action {
		case "add_comment", "create_thread":
			conversationID := s(data, "conversationId")
			if conversationID == "" {
				conversationID = s(data, "anchorUid")
			}
			content := s(data, "content")
			if conversationID == "" || content == "" {
				writeJSON(w, 422, false, nil, "Missing conversationId or content")
				return
			}
			if err := ensureConversation(db, conversationID, s(data, "documentId"), s(data, "selectedText"), i64(data, "userId")); err != nil {
				writeJSON(w, 500, false, nil, err.Error())
				return
			}
			if err := insertComment(db, conversationID, i64(data, "parentId"), i64(data, "userId"), s(data, "userName"), content); err != nil {
				writeJSON(w, 500, false, nil, err.Error())
				return
			}
			conv, err := conversationPayload(db, conversationID)
			if err != nil {
				writeJSON(w, 500, false, nil, err.Error())
				return
			}
			writeJSON(w, 200, true, conv, "")
		case "reply":
			conversationID := s(data, "conversationId")
			if err := insertComment(db, conversationID, i64(data, "parentId"), i64(data, "userId"), s(data, "userName"), s(data, "content")); err != nil {
				writeJSON(w, 500, false, nil, err.Error())
				return
			}
			conv, _ := conversationPayload(db, conversationID)
			writeJSON(w, 200, true, conv, "")
		case "lookup_conversation", "lookup_anchor":
			conversationID := s(data, "conversationId")
			if conversationID == "" {
				conversationID = s(data, "anchorUid")
			}
			conv, err := conversationPayload(db, conversationID)
			if err != nil {
				writeJSON(w, 404, false, nil, "Conversation not found")
				return
			}
			writeJSON(w, 200, true, map[string]interface{}{"conversationId": conversationID, "selectedText": conv.SelectedText, "conversation": conv, "anchorUid": conversationID, "threads": []interface{}{}}, "")
		case "edit_comment":
			_, err := execDB(db, "UPDATE librepad_comments SET content = ?, updated_at = ? WHERE id = ? AND status != ?", s(data, "content"), nowSQL(), i64(data, "commentId"), StatusDeleted)
			if err != nil {
				writeJSON(w, 500, false, nil, err.Error())
				return
			}
			writeJSON(w, 200, true, map[string]bool{"ok": true}, "")
		case "delete_comment":
			_, err := execDB(db, "UPDATE librepad_comments SET status = ?, updated_at = ? WHERE id = ?", StatusDeleted, nowSQL(), i64(data, "commentId"))
			if err != nil {
				writeJSON(w, 500, false, nil, err.Error())
				return
			}
			writeJSON(w, 200, true, map[string]bool{"ok": true}, "")
		case "resolve_comment":
			status := i64(data, "status")
			if status == 0 {
				status = StatusResolved
			}
			_, err := execDB(db, "UPDATE librepad_comments SET status = ?, updated_at = ? WHERE id = ?", status, nowSQL(), i64(data, "commentId"))
			if err != nil {
				writeJSON(w, 500, false, nil, err.Error())
				return
			}
			writeJSON(w, 200, true, map[string]bool{"ok": true}, "")
		default:
			writeJSON(w, 404, false, nil, "Unknown action")
		}
	})
}
