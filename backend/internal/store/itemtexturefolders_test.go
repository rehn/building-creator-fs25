package store

import (
	"encoding/json"
	"errors"
	"testing"
)

// Items and textures are in the app's folders too: one folder holds buildings, props, mods, items and textures, and a rename or a delete follows all of them.
func TestItemAndTextureFolders(t *testing.T) {
	s := openTest(t)
	u := mustUser(t, s, "anna@example.se")
	other := mustUser(t, s, "bo@example.se")

	a, err := s.CreateAsset(ctx, u.ID, "Foderbord", json.RawMessage(`{}`), nil)
	if err != nil || a.Folder != "" {
		t.Fatalf("a new item is in no folder: %+v %v", a, err)
	}
	tx, err := s.CreateTexture(ctx, u.ID, sampleTexture())
	if err != nil || tx.Folder != "" {
		t.Fatalf("a new texture is in no folder: %+v %v", tx, err)
	}
	moved, err := s.SetAssetFolder(ctx, u.ID, a.ID, "Ladan")
	if err != nil || moved.Folder != "Ladan" || !moved.UpdatedAt.Equal(a.UpdatedAt) {
		t.Fatalf("moved item (a move is not an edit: the time stays): %+v %v", moved, err)
	}
	if _, err := s.SetTextureFolder(ctx, u.ID, tx.ID, "Ladan"); err != nil {
		t.Fatal(err)
	}
	if list, _ := s.ListTextures(ctx, u.ID); len(list) != 1 || list[0].Folder != "Ladan" {
		t.Fatalf("the list says the folder: %+v", list)
	}
	// not someone else's
	if _, err := s.SetAssetFolder(ctx, other.ID, a.ID, "X"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("an item of another user: %v", err)
	}
	if _, err := s.SetTextureFolder(ctx, other.ID, tx.ID, "X"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("a texture of another user: %v", err)
	}
	// a shared item is in its owner's folder, and in none for the others
	if _, err := s.SetAssetShared(ctx, u.ID, a.ID, true); err != nil {
		t.Fatal(err)
	}
	if list, _ := s.ListAssets(ctx, other.ID); len(list) != 1 || list[0].Folder != "" || list[0].Mine {
		t.Fatalf("seen by another: %+v", list)
	}

	all, err := s.AllFolders(ctx, u.ID)
	if err != nil || len(all) != 1 || all[0] != (FolderInfo{Name: "Ladan", Items: 1, Textures: 1}) {
		t.Fatalf("the folder counts them: %+v %v", all, err)
	}

	// a rename takes them with it, and not into a folder that holds something
	if err := s.CreateFolder(ctx, u.ID, "Ladugården"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.RenameFolder(ctx, u.ID, "Ladugården", "Ladan"); !errors.Is(err, ErrConflict) {
		t.Fatalf("into a folder that holds an item: %v", err)
	}
	if _, err := s.RenameFolder(ctx, u.ID, "Ladan", "Stora ladan"); err != nil {
		t.Fatal(err)
	}
	if g, _ := s.GetAsset(ctx, u.ID, a.ID); g.Folder != "Stora ladan" {
		t.Fatalf("the item followed: %+v", g)
	}
	if g, _ := s.GetTexture(ctx, u.ID, tx.ID); g.Folder != "Stora ladan" {
		t.Fatalf("the texture followed: %+v", g)
	}
	// a folder that holds only an item or a texture can be renamed (it is there)
	if err := s.DeleteFolder(ctx, u.ID, "Stora ladan"); err != nil {
		t.Fatal(err)
	}
	if g, _ := s.GetAsset(ctx, u.ID, a.ID); g.Folder != "" || g.Name != "Foderbord" {
		t.Fatalf("out of it, and still there: %+v", g)
	}
	if g, _ := s.GetTexture(ctx, u.ID, tx.ID); g.Folder != "" {
		t.Fatalf("the texture too: %+v", g)
	}
	if err := s.DeleteFolder(ctx, u.ID, "Stora ladan"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("deleted twice: %v", err)
	}
}
