package store

import (
	"errors"
	"testing"
)

// The zip of a whole mod (the game mod, made in the browser) is kept with the version of the mod it was made from.
func TestModPackage(t *testing.T) {
	s := openTest(t)
	u := mustUser(t, s, "anna@example.se")
	other := mustUser(t, s, "bo@example.se")
	m, err := s.CreateMod(ctx, u.ID, "Gården", nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.GetModPackage(ctx, u.ID, m.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("none yet: %v", err)
	}
	if v, err := s.ModPackageVersion(ctx, u.ID, m.ID); err != nil || v != 0 {
		t.Fatalf("version of none: %d %v", v, err)
	}

	if err := s.PutModPackage(ctx, u.ID, m.ID, m.Version, []byte("PK one")); err != nil {
		t.Fatal(err)
	}
	got, err := s.GetModPackage(ctx, u.ID, m.ID)
	if err != nil || got.Version != m.Version || string(got.Zip) != "PK one" || got.UpdatedAt.IsZero() {
		t.Fatalf("stored: %+v %v", got, err)
	}
	// a second one replaces the first
	if err := s.PutModPackage(ctx, u.ID, m.ID, m.Version, []byte("PK two")); err != nil {
		t.Fatal(err)
	}
	if got, _ = s.GetModPackage(ctx, u.ID, m.ID); string(got.Zip) != "PK two" {
		t.Fatalf("replaced: %+v", got)
	}

	// made from an old version of the mod: refused (the mod was saved again)
	m2, _ := s.UpdateMod(ctx, u.ID, m.ID, ModUpdate{Data: []byte(`{"a":1}`)}, 0)
	if err := s.PutModPackage(ctx, u.ID, m.ID, m.Version, []byte("old")); !errors.Is(err, ErrConflict) {
		t.Fatalf("old version: %v", err)
	}
	if v, _ := s.ModPackageVersion(ctx, u.ID, m.ID); v != m.Version || v == m2.Version {
		t.Fatalf("the stored one says which version it is from: %d", v)
	}

	// someone else's mod, and a mod that is gone
	if err := s.PutModPackage(ctx, other.ID, m.ID, m2.Version, []byte("x")); !errors.Is(err, ErrNotFound) {
		t.Fatalf("not yours: %v", err)
	}
	if _, err := s.GetModPackage(ctx, other.ID, m.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("not yours to read: %v", err)
	}
	if err := s.DeleteMod(ctx, u.ID, m.ID); err != nil {
		t.Fatal(err)
	}
	var n int
	if err := s.queryRow(ctx, `SELECT COUNT(*) FROM mod_packages`).Scan(&n); err != nil || n != 0 {
		t.Fatalf("the package goes with the mod: %d %v", n, err)
	}
}

// The 3D model of the whole mod (obj + mtl) is kept with its zip; every change of what is kept is a new Rev, which is what a program that caches by version keys on.
func TestModPackageModelAndRev(t *testing.T) {
	s := openTest(t)
	u := mustUser(t, s, "anna@example.se")
	other := mustUser(t, s, "bo@example.se")
	m, _ := s.CreateMod(ctx, u.ID, "Gården", nil)

	if err := s.PutModPackageModel(ctx, u.ID, m.ID, m.Version, []byte("v 1 2 3"), []byte("newmtl a")); !errors.Is(err, ErrNotFound) {
		t.Fatalf("no zip to attach it to: %v", err)
	}
	if err := s.PutModPackage(ctx, u.ID, m.ID, m.Version, []byte("PK one")); err != nil {
		t.Fatal(err)
	}
	p, _ := s.GetModPackage(ctx, u.ID, m.ID)
	if len(p.Obj) != 0 || p.Rev < 1 {
		t.Fatalf("a zip alone has no model: %+v", p)
	}
	rev1 := p.Rev
	if err := s.PutModPackageModel(ctx, other.ID, m.ID, m.Version, []byte("x"), []byte("y")); !errors.Is(err, ErrNotFound) {
		t.Fatalf("not yours: %v", err)
	}
	if err := s.PutModPackageModel(ctx, u.ID, m.ID, m.Version+1, []byte("x"), []byte("y")); !errors.Is(err, ErrConflict) {
		t.Fatalf("the zip is of another version: %v", err)
	}
	if err := s.PutModPackageModel(ctx, u.ID, m.ID, m.Version, []byte("v 1 2 3"), []byte("newmtl a")); err != nil {
		t.Fatal(err)
	}
	p, _ = s.GetModPackage(ctx, u.ID, m.ID)
	if string(p.Obj) != "v 1 2 3" || string(p.Mtl) != "newmtl a" || string(p.Zip) != "PK one" || p.Rev <= rev1 {
		t.Fatalf("the model is kept and is a new rev: %+v", p)
	}
	rev2 := p.Rev
	// a new zip is a new rev, and the model that belonged to the old zip is gone
	if err := s.PutModPackage(ctx, u.ID, m.ID, m.Version, []byte("PK two")); err != nil {
		t.Fatal(err)
	}
	p, _ = s.GetModPackage(ctx, u.ID, m.ID)
	if len(p.Obj) != 0 || p.Rev <= rev2 {
		t.Fatalf("a new zip: %+v", p)
	}
}

// ModMembers: the ids of the buildings and props that are in a mod, which the API lists as the mod instead.
func TestModMemberIDs(t *testing.T) {
	s := openTest(t)
	u := mustUser(t, s, "anna@example.se")
	a, _ := s.CreateProject(ctx, u.ID, "A", nil)
	b, _ := s.CreateProject(ctx, u.ID, "B", nil)
	m, _ := s.CreateMod(ctx, u.ID, "Gården", nil)
	items := []ModItem{{ID: "i1", Kind: ModBuilding, Ref: a.ID}}
	mu, err := s.UpdateMod(ctx, u.ID, m.ID, ModUpdate{Items: &items}, 0)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.PutModPackage(ctx, u.ID, m.ID, mu.Version, []byte("PK")); err != nil {
		t.Fatal(err)
	}
	got, err := s.PackagedModMemberIDs(ctx, u.ID)
	if err != nil || !got[a.ID] || got[b.ID] || len(got) != 1 {
		t.Fatalf("only what is in a mod that has a package: %v %v", got, err)
	}
}
