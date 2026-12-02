package store

import (
	"context"
	"errors"
)

// ErrEdited: a person has changed the building since a program generated it, so it is not deleted without force.
var ErrEdited = errors.New("edited since generated")

// DeleteGenerated deletes a building a program generated, found by its id, or by folder and source id when id is "". What a person made by
// hand is not found (ErrNotFound). An edited one is kept (ErrEdited, with the building) unless force is set.
func (s *Store) DeleteGenerated(ctx context.Context, userID int64, id, folder, sourceID string, force bool) (Project, error) {
	tx, err := s.begin(ctx)
	if err != nil {
		return Project{}, err
	}
	defer tx.Rollback()
	sel, args := `SELECT `+projectCols+` FROM projects WHERE user_id = ? AND id = ? AND generated_version > 0`, []any{userID, id}
	if id == "" {
		sel, args = `SELECT `+projectCols+` FROM projects WHERE user_id = ? AND folder = ? AND source_id = ? AND generated_version > 0`, []any{userID, folder, sourceID}
	}
	if s.dialect == postgres {
		sel += " FOR UPDATE"
	}
	cur, err := scanProject(tx.queryRow(ctx, sel, args...))
	if err != nil {
		return Project{}, err
	}
	if cur.Edited && !force {
		return cur, ErrEdited
	}
	if _, err := tx.exec(ctx, `DELETE FROM projects WHERE id = ? AND user_id = ?`, cur.ID, userID); err != nil {
		return Project{}, err
	}
	return cur, tx.Commit()
}
