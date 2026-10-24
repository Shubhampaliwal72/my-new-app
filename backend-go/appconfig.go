package main

import (
	_ "embed"
	"encoding/json"
)

//go:embed app-config.json
var applicationConfigJSON []byte

func applicationName() string {
	var config struct {
		Name string `json:"name"`
	}
	if err := json.Unmarshal(applicationConfigJSON, &config); err != nil || config.Name == "" {
		panic("invalid embedded app-config.json")
	}
	return config.Name
}
