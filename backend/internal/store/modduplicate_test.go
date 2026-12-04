package store

import (
	"encoding/json"
	"errors"
	"testing"
)

// A copy of a mod holds the same buildings and props, in the same places, with the same plan and folder, and is a mod of its own (the buildings are not copied:
// a mod follows them live).
func TestDuplicateMod(t *testing.T) {
	s := openTest(t)
	u := mustUser(t, s, "anna@example.se")
	other := mustUser(t, s, "bo@example.se")
	house, _ := s.CreateProject(ctx, u.ID, "Huset", json.RawMessage(`{}`))
	gone, _ := s.CreateProject(ctx, u.ID, "Borta", json.RawMessage(`{}`))
	m, _ := s.CreateMod(ctx, u.ID, "Gården", nil)
	items := []ModItem{{ID: "a", Kind: ModBuilding, Ref: house.ID, Type: "sheepPasture", X: 1, Z: -2, Rot: 90, Y: 4.5}, {ID: "b", Kind: ModBuilding, Ref: gone.ID}}
	folder, thumb := "Hallsberg", "data:image/png;base64,AAAA"
	if _, err := s.UpdateMod(ctx, u.ID, m.ID, ModUpdate{Items: &items, Data: json.RawMessage(`{"objects":[1]}`), Folder: &folder, Thumbnail: &thumb}, 0); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteProject(ctx, u.ID, gone.ID); err != nil {
		t.Fatal(err)
	}

	c, err := s.DuplicateMod(ctx, u.ID, m.ID, "Gården (copy)")
	if err != nil {
		t.Fatal(err)
	}
	if c.ID == m.ID || c.Name != "Gården (copy)" || c.Folder != folder || c.Thumbnail != thumb || string(c.Data) != `{"objects":[1]}` {
		t.Fatalf("the copy: %+v", c)
	}
	if len(c.Items) != 1 || c.Items[0].ID != "a" || c.Items[0].Ref != house.ID || c.Items[0].Type != "sheepPasture" || c.Items[0].X != 1 || c.Items[0].Rot != 90 || c.Items[0].Y != 4.5 {
		t.Fatalf("the same building in the same place (one that is gone is left out): %+v", c.Items)
	}
	if orig, _ := s.GetMod(ctx, u.ID, m.ID); orig.Name != "Gården" || len(orig.Items) != 2 {
		t.Fatalf("the original is as it was: %+v", orig)
	}
	if list, _ := s.ListMods(ctx, u.ID); len(list) != 2 {
		t.Fatalf("two mods: %d", len(list))
	}
	if _, err := s.DuplicateMod(ctx, other.ID, m.ID, "x"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("someone else's mod: %v", err)
	}
}
