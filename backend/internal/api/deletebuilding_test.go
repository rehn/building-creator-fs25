package api

import (
	"strings"
	"testing"

	"building-creator-fs25/backend/internal/store"
)

func TestDeleteGeneratedBuildingWithAToken(t *testing.T) {
	srv := newTestServer(t)
	c := signupAdmin(t, srv)
	read, write := makeToken(t, c, "Läsare", false), makeToken(t, c, "Kartan", true)
	gen := func(folder, source string) string {
		t.Helper()
		in := map[string]any{"folder": folder, "sourceId": source, "name": source, "settings": map[string]any{"kind": "house"}}
		return decode[genReply](t, tokenCall(t, srv, write, "POST", "/api/v1/buildings", in)).Building.ID
	}
	a, b, other := gen("Hallsberg", "way/1"), gen("Hallsberg", "way/2"), gen("Askersund", "way/1")
	own := decode[store.Project](t, c.do("POST", "/api/projects", map[string]any{"name": "Min egen", "data": map[string]any{"kind": "house"}}))
	m := decode[store.Mod](t, c.do("POST", "/api/mods", map[string]any{"name": "Mod"}))

	// a reading token and no token may not
	expectError(t, tokenCall(t, srv, read, "DELETE", "/api/v1/buildings/"+a, nil), 403, "forbidden")
	expectError(t, tokenCall(t, srv, "", "DELETE", "/api/v1/buildings/"+a, nil), 401, "unauthorized")

	// what a person made by hand, and a mod, are not there for a token
	expectError(t, tokenCall(t, srv, write, "DELETE", "/api/v1/buildings/"+own.ID, nil), 404, "not_found")
	expectError(t, tokenCall(t, srv, write, "DELETE", "/api/v1/buildings/"+m.ID, nil), 404, "not_found")
	expect(t, c.do("GET", "/api/projects/"+own.ID, nil), 200)

	// by id
	del := decode[struct {
		Deleted bool
		ID      string
	}](t, tokenCall(t, srv, write, "DELETE", "/api/v1/buildings/"+a, nil))
	if !del.Deleted || del.ID != a {
		t.Fatalf("deleted: %+v", del)
	}
	expect(t, c.do("GET", "/api/projects/"+a, nil), 404)
	expectError(t, tokenCall(t, srv, write, "DELETE", "/api/v1/buildings/"+a, nil), 404, "not_found")

	// by folder and source id: only that folder's building
	del = decode[struct {
		Deleted bool
		ID      string
	}](t, tokenCall(t, srv, write, "DELETE", "/api/v1/buildings?folder=Hallsberg&sourceId=way/2", nil))
	if !del.Deleted || del.ID != b {
		t.Fatalf("deleted by source: %+v", del)
	}
	expectError(t, tokenCall(t, srv, write, "DELETE", "/api/v1/buildings?folder=Hallsberg&sourceId=way/2", nil), 404, "not_found")
	expect(t, c.do("GET", "/api/projects/"+other, nil), 200)
	expectError(t, tokenCall(t, srv, write, "DELETE", "/api/v1/buildings?folder=Hallsberg", nil), 400, "invalid_request")
	expectError(t, tokenCall(t, srv, write, "DELETE", "/api/v1/buildings?sourceId=way/1", nil), 400, "invalid_request")
}

func TestDeleteEditedBuildingNeedsForce(t *testing.T) {
	srv := newTestServer(t)
	c := signupAdmin(t, srv)
	write := makeToken(t, c, "Kartan", true)
	made := decode[genReply](t, tokenCall(t, srv, write, "POST", "/api/v1/buildings", map[string]any{"folder": "Hallsberg", "sourceId": "way/1", "name": "A", "settings": map[string]any{"kind": "house"}}))
	id := made.Building.ID
	expect(t, c.do("PATCH", "/api/projects/"+id, map[string]any{"name": "Min stuga", "version": made.Building.Version}), 200)

	rec := tokenCall(t, srv, write, "DELETE", "/api/v1/buildings/"+id, nil)
	expectError(t, rec, 409, "edited")
	if !strings.Contains(rec.Body.String(), "Min stuga") {
		t.Fatalf("the answer should name the building: %s", rec.Body.String())
	}
	expectError(t, tokenCall(t, srv, write, "DELETE", "/api/v1/buildings?folder=Hallsberg&sourceId=way/1", nil), 409, "edited")
	expect(t, c.do("GET", "/api/projects/"+id, nil), 200)

	expect(t, tokenCall(t, srv, write, "DELETE", "/api/v1/buildings/"+id+"?force=true", nil), 200)
	expect(t, c.do("GET", "/api/projects/"+id, nil), 404)
}
