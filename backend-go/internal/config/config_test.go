package config

import (
	"testing"
)

func TestEnvironmentPrecedence(t *testing.T) {
	t.Setenv("HTTP_PORT", "invalid")
	t.Setenv("BACKEND_PORT", "9001")
	if Load("test").HTTPPort != DefaultHTTPPort {
		t.Fatal("invalid higher priority value must block fallback")
	}
	t.Setenv("HTTP_PORT", "")
	if Load("test").HTTPPort != 9001 {
		t.Fatal("fallback changed")
	}
	if New("test", WithPorts(0, 0, 0)).HTTPPort != 0 {
		t.Fatal("test option changed")
	}
}
