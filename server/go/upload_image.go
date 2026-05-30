package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

var allowedImageMime = map[string]bool{"image/jpeg": true, "image/png": true, "image/gif": true, "image/webp": true}
var allowedImageExt = map[string]bool{".jpg": true, ".jpeg": true, ".png": true, ".gif": true, ".webp": true}

func safePathPart(v string) string {
	re := regexp.MustCompile(`[^a-zA-Z0-9_-]`)
	v = re.ReplaceAllString(v, "_")
	if v == "" {
		return "default"
	}
	if len(v) > 80 {
		return v[:80]
	}
	return v
}

func randomHex(n int) string {
	buf := make([]byte, n)
	_, _ = rand.Read(buf)
	return hex.EncodeToString(buf)
}

func saveUploadedImage(file multipart.File, header *multipart.FileHeader, bucket string) (map[string]interface{}, error) {
	ext := strings.ToLower(filepath.Ext(header.Filename))
	if !allowedImageExt[ext] {
		return nil, fmt.Errorf("invalid image extension")
	}
	if header.Size > int64(envInt("LIBREPAD_MAX_IMAGE_SIZE", 10*1024*1024)) {
		return nil, fmt.Errorf("file too large")
	}
	mime := header.Header.Get("Content-Type")
	if !allowedImageMime[mime] {
		return nil, fmt.Errorf("invalid image type")
	}

	root := env("LIBREPAD_UPLOAD_DIR", "uploads/images")
	bucket = safePathPart(bucket)
	dir := filepath.Join(root, bucket)
	if err := os.MkdirAll(dir, 0775); err != nil {
		return nil, err
	}
	filename := fmt.Sprintf("%d_%s%s", time.Now().Unix(), randomHex(8), ext)
	path := filepath.Join(dir, filename)
	out, err := os.Create(path)
	if err != nil {
		return nil, err
	}
	defer out.Close()
	if _, err := io.Copy(out, file); err != nil {
		return nil, err
	}
	publicPath := strings.TrimRight(os.Getenv("LIBREPAD_PUBLIC_PATH"), "/")
	url := fmt.Sprintf("%s/uploads/images/%s/%s", publicPath, bucket, filename)
	return map[string]interface{}{"url": url, "filename": filename, "size": header.Size}, nil
}

func envInt(key string, fallback int) int {
	var n int
	if _, err := fmt.Sscan(os.Getenv(key), &n); err == nil && n > 0 {
		return n
	}
	return fallback
}

func RegisterUpload(mux *http.ServeMux) {
	mux.HandleFunc("/upload-image.php", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodOptions {
			_ = json.NewEncoder(w).Encode(Envelope{Success: true, Data: map[string]bool{"ok": true}})
			return
		}
		if r.Method != http.MethodPost {
			writeJSON(w, 405, false, nil, "Only POST allowed")
			return
		}
		if err := r.ParseMultipartForm(int64(envInt("LIBREPAD_MAX_IMAGE_SIZE", 10*1024*1024))); err != nil {
			writeJSON(w, 400, false, nil, err.Error())
			return
		}
		file, header, err := r.FormFile("image")
		if err != nil {
			writeJSON(w, 400, false, nil, "No file uploaded")
			return
		}
		defer file.Close()
		bucket := r.FormValue("documentId")
		if bucket == "" {
			bucket = r.FormValue("organizationId")
		}
		data, err := saveUploadedImage(file, header, bucket)
		if err != nil {
			writeJSON(w, 400, false, nil, err.Error())
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"success": true, "data": data, "error": nil, "url": data["url"], "filename": data["filename"], "size": data["size"]})
	})
}
