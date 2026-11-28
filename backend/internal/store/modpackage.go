package store

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

// A ModPackage is the game mod of a whole mod as one zip (modDesc.xml, the placeable, its i3d, textures ...), made in the browser (the export is JavaScript)
// and kept so that other programs, such as the map app, can fetch it. Version is the version of the mod it was made from: a mod saved after that has a
// newer version, and the package is out of date.
type ModPackage struct {
	Version   int64
	Zip       []byte
	Obj, Mtl  []byte // the mod's 3D model as the map app draws it (the editor sends it after the zip; empty until then)
	Rev       int64  // goes up with every change of what is kept (a new zip, a new model): a program that caches by version keys on it
	UpdatedAt time.Time
}

// PutModPackage stores the package of a mod of the user's, which must be made from the mod's current version (else ErrConflict: the mod was saved again
// and a package of that version is on its way). It replaces the one before.
func (s *Store) PutModPackage(ctx context.Context, userID int64, modID string, version int64, zip []byte) error {
	return s.inTx(ctx, func(tx *txx) error {
		sel := `SELECT version FROM mods WHERE id = ? AND user_id = ?`
		if s.dialect == postgres {
			sel += " FOR UPDATE"
		}
		var cur int64
		if err := tx.queryRow(ctx, sel, modID, userID).Scan(&cur); errors.Is(err, sql.ErrNoRows) {
			return ErrNotFound
		} else if err != nil {
			return err
		}
		if cur != version {
			return ErrConflict
		}
		var rev int64
		if err := tx.queryRow(ctx, `SELECT rev FROM mod_packages WHERE mod_id = ?`, modID).Scan(&rev); err != nil && !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		if _, err := tx.exec(ctx, `DELETE FROM mod_packages WHERE mod_id = ?`, modID); err != nil {
			return err
		}
		_, err := tx.exec(ctx, `INSERT INTO mod_packages (mod_id, version, zip, updated_at, rev) VALUES (?, ?, ?, ?, ?)`, modID, version, zip, s.ms(), rev+1)
		return err
	})
}

// PutModPackageModel adds the 3D model (obj and mtl) to the stored package of a mod of the user's, which must be the one made from `version` (ErrConflict if the
// package is of another version, ErrNotFound if the mod is not theirs or has no package). It is a new Rev.
func (s *Store) PutModPackageModel(ctx context.Context, userID int64, modID string, version int64, obj, mtl []byte) error {
	return s.inTx(ctx, func(tx *txx) error {
		sel := `SELECT k.version FROM mod_packages k JOIN mods m ON m.id = k.mod_id WHERE k.mod_id = ? AND m.user_id = ?`
		if s.dialect == postgres {
			sel += " FOR UPDATE OF k"
		}
		var cur int64
		if err := tx.queryRow(ctx, sel, modID, userID).Scan(&cur); errors.Is(err, sql.ErrNoRows) {
			return ErrNotFound
		} else if err != nil {
			return err
		}
		if cur != version {
			return ErrConflict
		}
		_, err := tx.exec(ctx, `UPDATE mod_packages SET obj = ?, mtl = ?, rev = rev + 1, updated_at = ? WHERE mod_id = ?`, obj, mtl, s.ms(), modID)
		return err
	})
}

// PackagedModMemberIDs is the set of ids of the buildings and props that are in a mod of the user's that has a package: the API lists that mod in their place.
func (s *Store) PackagedModMemberIDs(ctx context.Context, userID int64) (map[string]bool, error) {
	rows, err := s.query(ctx, `SELECT DISTINCT i.ref_id FROM mod_items i JOIN mods m ON m.id = i.mod_id JOIN mod_packages k ON k.mod_id = m.id WHERE m.user_id = ?`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := map[string]bool{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids[id] = true
	}
	return ids, rows.Err()
}

// GetModPackage returns the package of a mod of the user's, or ErrNotFound if the mod is not theirs or has none.
func (s *Store) GetModPackage(ctx context.Context, userID int64, modID string) (ModPackage, error) {
	var p ModPackage
	var updated int64
	err := s.queryRow(ctx, `SELECT k.version, k.zip, k.obj, k.mtl, k.rev, k.updated_at FROM mod_packages k JOIN mods m ON m.id = k.mod_id WHERE k.mod_id = ? AND m.user_id = ?`,
		modID, userID).Scan(&p.Version, &p.Zip, &p.Obj, &p.Mtl, &p.Rev, &updated)
	if errors.Is(err, sql.ErrNoRows) {
		return ModPackage{}, ErrNotFound
	}
	p.UpdatedAt = time.UnixMilli(updated)
	return p, err
}

// ModPackageVersion is the version of the mod the stored package was made from, 0 when there is none.
func (s *Store) ModPackageVersion(ctx context.Context, userID int64, modID string) (int64, error) {
	var v int64
	err := s.queryRow(ctx, `SELECT k.version FROM mod_packages k JOIN mods m ON m.id = k.mod_id WHERE k.mod_id = ? AND m.user_id = ?`, modID, userID).Scan(&v)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, nil
	}
	return v, err
}

// A ModPackageInfo is what the API lists of a mod's package without its bytes.
type ModPackageInfo struct {
	Rev      int64
	HasModel bool
}

// ModPackageInfos tells, for each mod of the user's that has a package, its Rev and whether its 3D model has been sent.
func (s *Store) ModPackageInfos(ctx context.Context, userID int64) (map[string]ModPackageInfo, error) {
	rows, err := s.query(ctx, `SELECT k.mod_id, k.rev, LENGTH(k.obj) FROM mod_packages k JOIN mods m ON m.id = k.mod_id WHERE m.user_id = ?`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]ModPackageInfo{}
	for rows.Next() {
		var id string
		var i ModPackageInfo
		var n int64
		if err := rows.Scan(&id, &i.Rev, &n); err != nil {
			return nil, err
		}
		i.HasModel = n > 0
		out[id] = i
	}
	return out, rows.Err()
}
