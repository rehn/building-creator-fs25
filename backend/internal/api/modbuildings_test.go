package api

import (
	"bytes"
	"fmt"
	"mime/multipart"
	"net/http/httptest"
	"strings"
	"testing"

	"building-creator-fs25/backend/internal/store"
)

func putModPackageModel(c *client, id string, version int64, files map[string]string) *httptest.ResponseRecorder {
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	for _, name := range []string{"obj", "mtl"} {
		if data, ok := files[name]; ok {
			w, _ := mw.CreateFormFile(name, name)
			w.Write([]byte(data))
		}
	}
	mw.Close()
	req := httptest.NewRequest("PUT", fmt.Sprintf("/api/mods/%s/package/model?version=%d", id, version), &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	req.Header.Set("Origin", origin)
	return c.send(req)
}

// The map app reads buildings only: a mod that has a game mod is one entry of GET /api/v1/buildings (kind "mod"), with the files of a building, and what is in it is not listed.
func TestModIsListedAsABuilding(t *testing.T) {
	srv := newTestServer(t)
	c := signupAdmin(t, srv)
	friend := signupFriend(t, srv, c, "friend@example.se")
	tok := decode[tokenReply](t, c.do("POST", "/api/tokens", map[string]any{"name": "Kartan"})).Token
	ftok := decode[tokenReply](t, friend.do("POST", "/api/tokens", map[string]any{"name": "x"})).Token

	inMod := decode[struct{ ID string }](t, c.do("POST", "/api/projects", map[string]any{"name": "Ladan", "data": map[string]any{"kind": "house"}}))
	alone := decode[struct{ ID string }](t, c.do("POST", "/api/projects", map[string]any{"name": "Stugan", "data": map[string]any{"kind": "house"}}))
	m := decode[store.Mod](t, c.do("POST", "/api/mods", map[string]any{"name": "Stora gården"}))
	m = decode[store.Mod](t, c.do("PATCH", "/api/mods/"+m.ID, map[string]any{"version": m.Version, "thumbnail": tinyPNG,
		"items": []map[string]any{{"kind": "building", "ref": inMod.ID}}}))

	type entry struct {
		ID, Name, Kind, Icon, Obj, Mtl, Mod, Folder string
		Version                                     int64
		HasModel, Generated                         bool
		SourceID                                    string
		Placeable                                   *struct{ Type string }
	}
	list := func(q string) map[string]entry {
		out := map[string]entry{}
		for _, b := range decode[struct{ Buildings []entry }](t, bearer(t, srv, tok, "/api/v1/buildings"+q)).Buildings {
			out[b.ID] = b
		}
		return out
	}

	// no game mod yet: the mod is not listed (it has no files to give), what is in it is
	if got := list(""); len(got) != 2 || got[inMod.ID].ID == "" || got[m.ID].ID != "" {
		t.Fatalf("before the game mod: %+v", got)
	}
	expectError(t, bearer(t, srv, tok, "/api/v1/buildings/"+m.ID), 404, "not_found")

	// the zip: the mod is listed in place of what is in it; the model is not there yet
	zipData := modZip(t)
	expect(t, putPackage(c, m.ID, m.Version, zipData), 204)
	got := list("")
	e := got[m.ID]
	if len(got) != 2 || got[inMod.ID].ID != "" || got[alone.ID].ID == "" {
		t.Fatalf("the mod stands for what is in it: %+v", got)
	}
	base := "/api/v1/buildings/" + m.ID
	if e.Name != "Stora gården" || e.Kind != "mod" || e.HasModel || e.Generated || e.SourceID != "" || e.Version < 1 ||
		e.Icon != base+"/icon" || e.Obj != base+"/model.obj" || e.Mtl != base+"/model.mtl" || e.Mod != base+"/mod.zip" {
		t.Fatalf("the entry: %+v", e)
	}
	v1 := e.Version
	expectError(t, bearer(t, srv, tok, base+"/model.obj"), 404, "not_found")

	// the model: a new version, and the files are served as a building's are
	expectError(t, putModPackageModel(friend, m.ID, m.Version, map[string]string{"obj": "v 1 2 3\n", "mtl": "newmtl a\n"}), 404, "not_found")
	expectError(t, putModPackageModel(c, m.ID, m.Version+3, map[string]string{"obj": "v 1 2 3\n", "mtl": "newmtl a\n"}), 409, "version_conflict")
	expectError(t, putModPackageModel(c, m.ID, m.Version, map[string]string{"obj": "v 1 2 3\n"}), 400, "invalid_model")
	expectError(t, putModPackageModel(c, m.ID, 0, map[string]string{"obj": "v 1 2 3\n", "mtl": "newmtl a\n"}), 400, "invalid_version")
	expect(t, putModPackageModel(c, m.ID, m.Version, map[string]string{"obj": "v 1 2 3\n", "mtl": "newmtl a\n"}), 204)
	e = list("")[m.ID]
	if !e.HasModel || e.Version <= v1 {
		t.Fatalf("with the model: %+v (was version %d)", e, v1)
	}
	for file, want := range map[string]string{"model.obj": "v 1 2 3\n", "model.mtl": "newmtl a\n", "game-mod.zip": string(zipData), "mod.zip": string(zipData)} {
		rec := bearer(t, srv, tok, base+"/"+file)
		expect(t, rec, 200)
		if rec.Body.String() != want || rec.Header().Get("ETag") == "" {
			t.Fatalf("%s: %q", file, rec.Body.String())
		}
	}
	rec := bearer(t, srv, tok, base+"/model.obj")
	again := httptest.NewRequest("GET", base+"/model.obj", nil)
	again.Header.Set("Authorization", "Bearer "+tok)
	again.Header.Set("If-None-Match", rec.Header().Get("ETag"))
	expect(t, newClient(t, srv).send(again), 304)
	if img := bearer(t, srv, tok, base+"/icon"); img.Code != 200 || !strings.HasPrefix(img.Body.String(), "\x89PNG") {
		t.Fatalf("the mod's picture: %d", img.Code)
	}
	one := decode[entry](t, bearer(t, srv, tok, base))
	if one.ID != m.ID || one.Kind != "mod" || false {
		t.Fatalf("one: %+v", one)
	}

	// a new zip is a new version again (what the map app keeps is made from the old one)
	v2 := e.Version
	expect(t, putPackage(c, m.ID, m.Version, zipData), 204)
	if e = list("")[m.ID]; e.Version <= v2 || e.HasModel {
		t.Fatalf("a new zip: %+v", e)
	}

	// the folders filter works on mods as on buildings; someone else's token sees nothing
	if got := list("?folder="); got[m.ID].ID == "" {
		t.Fatalf("in no folder: %+v", got)
	}
	if got := list("?folder=Elsewhere"); got[m.ID].ID != "" {
		t.Fatalf("in another folder: %+v", got)
	}
	if got := decode[struct{ Buildings []entry }](t, bearer(t, srv, ftok, "/api/v1/buildings")).Buildings; len(got) != 0 {
		t.Fatalf("not theirs: %+v", got)
	}
	expectError(t, bearer(t, srv, ftok, base+"/game-mod.zip"), 404, "not_found")
}
