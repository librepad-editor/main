package main

import (
	"log"
	"net/http"
	"os"
)

func main() {
	db, driver, err := openDB()
	if err != nil {
		log.Fatal(err)
	}
	mux := http.NewServeMux()
	RegisterAPI(mux, db, driver)
	RegisterUpload(mux)
	mux.Handle("/uploads/images/", http.StripPrefix("/uploads/images/", http.FileServer(http.Dir(env("LIBREPAD_UPLOAD_DIR", "uploads/images")))))
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	log.Printf("LibrePad Go backend listening on http://localhost:%s", port)
	log.Fatal(http.ListenAndServe(":"+port, mux))
}
