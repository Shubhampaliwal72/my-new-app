package architecture

import (
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

const module = "github.com/yourname/messenger-backend"

func TestDependencies(t *testing.T) {
	root := filepath.Clean("../..")
	err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		relative, _ := filepath.Rel(root, path)
		name := strings.Split(filepath.ToSlash(relative), "/")
		owner := "root"
		if len(name) > 2 {
			owner = name[1]
		}
		file, err := parser.ParseFile(token.NewFileSet(), path, nil, parser.ParseComments)
		if err != nil {
			return err
		}
		inspectImports(t, path, owner, file)
		inspectConstruction(t, path, owner, file)
		inspectGlobals(t, path, owner, file)
		data, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		if strings.Count(string(data), "\n") > 300 {
			t.Errorf("%s exceeds 300 lines", path)
		}
		if owner == "root" && file.Name.Name != "appconfig" {
			t.Errorf("unexpected root package: %s", path)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(root, "main.go")); !os.IsNotExist(err) {
		t.Fatal("root main.go monolith returned")
	}
}
func inspectImports(t *testing.T, path, owner string, file *ast.File) {
	t.Helper()
	for _, spec := range file.Imports {
		imported, err := strconv.Unquote(spec.Path.Value)
		if err != nil {
			t.Fatal(err)
		}
		if !strings.HasPrefix(imported, module) {
			if strings.Contains(strings.Split(imported, "/")[0], ".") {
				t.Errorf("%s unexpected external import %s", path, imported)
			}
			continue
		}
		target := strings.TrimPrefix(imported, module+"/internal/")
		if !allowed(owner, target) {
			t.Errorf("%s (%s) must not import %s", path, owner, imported)
		}
	}
}
func allowed(owner, target string) bool {
	switch owner {
	case "messenger":
		return true
	case "root", "config", "domain", "logging", "architecture", "integration":
		return false
	case "protocol", "netinfo", "storage", "events", "diagnostics", "security":
		return target == "domain" || target == "logging"
	case "httpapi":
		return target == "app" || target == "domain"
	case "app":
		return target == "config" || target == "domain" || target == "diagnostics" || target == "logging"
	case "discovery", "transport", "messaging", "wshub":
		return target == "security" || target == "config" || target == "domain" || target == "protocol" || target == "netinfo" || target == "events" || target == "diagnostics" || target == "logging"
	}
	return false
}
func inspectConstruction(t *testing.T, path, owner string, file *ast.File) {
	if owner == "messenger" {
		return
	}
	aliases := map[string]string{}
	for _, spec := range file.Imports {
		p, _ := strconv.Unquote(spec.Path.Value)
		parts := strings.Split(p, "/")
		name := parts[len(parts)-1]
		if spec.Name != nil {
			name = spec.Name.Name
		}
		aliases[name] = parts[len(parts)-1]
	}
	services := map[string]bool{"storage": true, "events": true, "diagnostics": true, "discovery": true, "transport": true, "messaging": true, "wshub": true, "app": true, "httpapi": true}
	ast.Inspect(file, func(n ast.Node) bool {
		call, ok := n.(*ast.CallExpr)
		if !ok {
			return true
		}
		sel, ok := call.Fun.(*ast.SelectorExpr)
		if !ok || !strings.HasPrefix(sel.Sel.Name, "New") {
			return true
		}
		id, ok := sel.X.(*ast.Ident)
		if ok && services[aliases[id.Name]] {
			t.Errorf("%s constructs %s outside cmd", path, id.Name)
		}
		return true
	})
}
func inspectGlobals(t *testing.T, path, owner string, file *ast.File) {
	for _, decl := range file.Decls {
		g, ok := decl.(*ast.GenDecl)
		if !ok || g.Tok != token.VAR {
			continue
		}
		if owner == "root" && g.Doc != nil && strings.Contains(g.Doc.Text(), "go:embed") {
			continue
		}
		// Go excludes directives from Doc.Text, so inspect the source comments too.
		if owner == "root" && g.Doc != nil {
			embedded := false
			for _, c := range g.Doc.List {
				embedded = embedded || strings.HasPrefix(c.Text, "//go:embed ")
			}
			if embedded {
				continue
			}
		}
		t.Errorf("%s declares mutable package state", path)
	}
}
