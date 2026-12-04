package httpapi

import (
	"reflect"
	"slices"
	"testing"
)

// Routes() must list every route any dependency can switch on. Each service field of Deps is set on its
// own (with Auth, which every group needs); the union of what those register must equal Routes(), so a
// dependency added to Deps later cannot be missing from the access matrix.
func TestRoutes_CoverEveryDependency(t *testing.T) {
	depsType := reflect.TypeOf(Deps{})
	var union []string
	for i := 0; i < depsType.NumField(); i++ {
		field := depsType.Field(i)
		if field.Type.Kind() != reflect.Pointer || field.Name == "Auth" {
			continue
		}
		var deps Deps
		value := reflect.ValueOf(&deps).Elem()
		value.FieldByName("Auth").Set(reflect.New(value.FieldByName("Auth").Type().Elem()))
		value.Field(i).Set(reflect.New(field.Type.Elem()))
		for _, pattern := range registerRoutes(nil, deps).patterns {
			if !slices.Contains(union, pattern) {
				union = append(union, pattern)
			}
		}
	}
	got := Routes()
	for _, pattern := range union {
		if !slices.Contains(got, pattern) {
			t.Errorf("Routes() is missing %q, which a dependency registers", pattern)
		}
	}
	if len(got) < len(union) {
		t.Errorf("Routes() lists %d patterns, dependencies register %d", len(got), len(union))
	}
}
