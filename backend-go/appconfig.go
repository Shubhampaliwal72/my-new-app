// Package appconfig exposes the embedded application name shared with the desktop build.
// It must not start services or own mutable runtime state.
package appconfig

import (
	_ "embed"
	"encoding/json"
)

//go:embed app-config.json
var applicationConfigJSON []byte

func Name() string {
	var config struct {
		Name string `json:"name"`
	}
	if err := json.Unmarshal(applicationConfigJSON, &config); err != nil || config.Name == "" {
		panic("invalid embedded app-config.json")
	}
	return config.Name
}
