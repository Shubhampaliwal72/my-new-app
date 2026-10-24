// Package logging centralizes component-prefixed diagnostic output.
// It preserves the standard logger destination, timestamps and fatal exit behavior.
// It must not store mutable state or know about application services.
package logging

import "log"

func Printf(format string, args ...interface{}) { log.Printf(format, args...) }
func Println(args ...interface{})               { log.Println(args...) }
func Fatalf(format string, args ...interface{}) { log.Fatalf(format, args...) }
