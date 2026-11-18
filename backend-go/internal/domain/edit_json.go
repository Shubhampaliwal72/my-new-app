package domain

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"reflect"
	"strings"
	"unicode/utf8"
)

func DecodeEditJSON(raw []byte, v interface{}) error {
	if !utf8.Valid(raw) {
		return fmt.Errorf("invalid edit UTF-8")
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	if err := uniqueEditValue(decoder, 0); err != nil {
		return err
	}
	if _, err := decoder.Token(); err != io.EOF {
		return fmt.Errorf("trailing edit JSON")
	}
	if err := exactEditFields(raw, reflect.TypeOf(v).Elem()); err != nil {
		return err
	}
	decoder = json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	return decoder.Decode(v)
}
func uniqueEditValue(d *json.Decoder, depth int) error {
	if depth > 8 {
		return fmt.Errorf("edit JSON too deep")
	}
	token, e := d.Token()
	if e != nil {
		return e
	}
	delimiter, isDelimiter := token.(json.Delim)
	if !isDelimiter {
		return nil
	}
	if delimiter != '{' && delimiter != '[' {
		return fmt.Errorf("invalid edit JSON")
	}
	seen := map[string]bool{}
	for d.More() {
		if delimiter == '{' {
			k, e := d.Token()
			if e != nil {
				return e
			}
			key, ok := k.(string)
			if !ok || seen[key] {
				return fmt.Errorf("duplicate edit field")
			}
			seen[key] = true
		}
		if e := uniqueEditValue(d, depth+1); e != nil {
			return e
		}
	}
	_, e = d.Token()
	return e
}
func exactEditFields(raw []byte, t reflect.Type) error {
	if t.Kind() != reflect.Struct {
		return nil
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil || fields == nil {
		return fmt.Errorf("edit object required")
	}
	known := map[string]reflect.Type{}
	for i := 0; i < t.NumField(); i++ {
		field := t.Field(i)
		key := strings.Split(field.Tag.Get("json"), ",")[0]
		known[key] = field.Type
	}
	if len(fields) != len(known) {
		return fmt.Errorf("missing or unknown edit fields")
	}
	for key, value := range fields {
		kind, ok := known[key]
		if !ok || bytes.Equal(value, []byte("null")) {
			return fmt.Errorf("unknown or null edit field")
		}
		if err := exactEditFields(value, kind); err != nil {
			return err
		}
	}
	return nil
}
