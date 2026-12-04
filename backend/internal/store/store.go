// Package store keeps users, sessions, invites, projects and imported items (assets) in SQLite (default) or Postgres.
package store

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/base32"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	_ "github.com/jackc/pgx/v5/stdlib"
	_ "modernc.org/sqlite"
)

var (
	ErrNotFound   = errors.New("not found")
	ErrEmailTaken = errors.New("email already registered")
	ErrConflict   = errors.New("conflict")
	// ErrFolderClash: a building cannot move to a folder that has one with the same source id (the generate API's own id for it).
	ErrFolderClash = errors.New("a building with the same source id is in that folder")
)

type dialect int

const (
	sqlite dialect = iota
	postgres
)

type Store struct {
	db      *sql.DB
	dialect dialect
	// Now is the clock; tests replace it.
	Now func() time.Time
}

const schemaSQLite = `
CREATE TABLE IF NOT EXISTS users (
	id            INTEGER PRIMARY KEY,
	email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
	name          TEXT    NOT NULL DEFAULT '',
	password_hash TEXT,
	google_sub    TEXT    UNIQUE,
	sso_sub       TEXT,
	is_admin      INTEGER NOT NULL DEFAULT 0,
	created_at    INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
	token_hash TEXT    PRIMARY KEY,
	user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	expires_at INTEGER NOT NULL,
	created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS invites (
	id         INTEGER PRIMARY KEY,
	email      TEXT    NOT NULL COLLATE NOCASE,
	token_hash TEXT    NOT NULL UNIQUE,
	created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
	created_at INTEGER NOT NULL,
	expires_at INTEGER NOT NULL,
	used_at    INTEGER
);
CREATE INDEX IF NOT EXISTS invites_email ON invites(email);
CREATE TABLE IF NOT EXISTS projects (
	id         TEXT    PRIMARY KEY,
	user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	name       TEXT    NOT NULL,
	data       TEXT    NOT NULL,
	thumbnail  TEXT    NOT NULL DEFAULT '',
	version    INTEGER NOT NULL DEFAULT 1,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS projects_user ON projects(user_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS assets (
	id         TEXT    PRIMARY KEY,
	user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	name       TEXT    NOT NULL,
	meta       TEXT    NOT NULL,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS assets_user ON assets(user_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS asset_files (
	asset_id TEXT    NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
	pos      INTEGER NOT NULL,
	name     TEXT    NOT NULL,
	size     INTEGER NOT NULL,
	data     BLOB    NOT NULL,
	PRIMARY KEY (asset_id, name)
);
CREATE TABLE IF NOT EXISTS textures (
	id         TEXT    PRIMARY KEY,
	user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	name       TEXT    NOT NULL,
	size       INTEGER NOT NULL,
	meters     REAL    NOT NULL,
	thumb      TEXT    NOT NULL,
	diffuse    BLOB    NOT NULL,
	normal     BLOB    NOT NULL,
	specular   BLOB    NOT NULL,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS textures_user ON textures(user_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS parts (
	id         TEXT    PRIMARY KEY,
	user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	name       TEXT    NOT NULL,
	info       TEXT    NOT NULL DEFAULT '{}',
	data       TEXT    NOT NULL,
	shared     INTEGER NOT NULL DEFAULT 0,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS parts_user ON parts(user_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS mods (
	id         TEXT    PRIMARY KEY,
	user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	name       TEXT    NOT NULL,
	data       TEXT    NOT NULL DEFAULT '{}',
	version    INTEGER NOT NULL DEFAULT 1,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS mods_user ON mods(user_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS mod_items (
	mod_id TEXT    NOT NULL REFERENCES mods(id) ON DELETE CASCADE,
	id     TEXT    NOT NULL,
	pos    INTEGER NOT NULL,
	kind   TEXT    NOT NULL,
	ref_id TEXT    NOT NULL,
	type   TEXT    NOT NULL DEFAULT '',
	x      REAL    NOT NULL DEFAULT 0,
	z      REAL    NOT NULL DEFAULT 0,
	rot    REAL    NOT NULL DEFAULT 0,
	y      REAL    NOT NULL DEFAULT 0,
	PRIMARY KEY (mod_id, id)
);
CREATE INDEX IF NOT EXISTS mod_items_ref ON mod_items(kind, ref_id);
CREATE TABLE IF NOT EXISTS project_models (
	project_id TEXT    PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
	version    INTEGER NOT NULL,
	obj        BLOB    NOT NULL,
	mtl        BLOB    NOT NULL,
	mod_zip    BLOB    NOT NULL,
	updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS mod_packages (
	mod_id     TEXT    PRIMARY KEY REFERENCES mods(id) ON DELETE CASCADE,
	version    INTEGER NOT NULL,
	zip        BLOB    NOT NULL,
	updated_at INTEGER NOT NULL,
	rev        INTEGER NOT NULL DEFAULT 1,
	obj        BLOB    NOT NULL DEFAULT x'',
	mtl        BLOB    NOT NULL DEFAULT x''
);
CREATE TABLE IF NOT EXISTS folders (
	user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	name       TEXT    NOT NULL,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (user_id, name)
);
CREATE TABLE IF NOT EXISTS api_tokens (
	id           TEXT    PRIMARY KEY,
	user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	name         TEXT    NOT NULL,
	token_hash   TEXT    NOT NULL UNIQUE,
	prefix       TEXT    NOT NULL,
	created_at   INTEGER NOT NULL,
	last_used_at INTEGER
);
CREATE INDEX IF NOT EXISTS api_tokens_user ON api_tokens(user_id);
CREATE TABLE IF NOT EXISTS templates (
	id         TEXT    PRIMARY KEY,
	kind       TEXT    NOT NULL,
	name       TEXT    NOT NULL,
	blurb      TEXT    NOT NULL DEFAULT '',
	settings   TEXT    NOT NULL DEFAULT '{}',
	thumbnail  TEXT    NOT NULL DEFAULT '',
	suggestion TEXT,
	project_id TEXT    NOT NULL DEFAULT '',
	published  INTEGER NOT NULL DEFAULT 0,
	created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS template_photos (
	template_id TEXT    NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
	pos         INTEGER NOT NULL,
	type        TEXT    NOT NULL,
	data        BLOB    NOT NULL,
	PRIMARY KEY (template_id, pos)
);
`

// Same tables for Postgres. Emails are unique and looked up case-insensitively through lower(email),
// like COLLATE NOCASE in SQLite. Times are Unix milliseconds in both.
const schemaPostgres = `
CREATE TABLE IF NOT EXISTS users (
	id            BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
	email         TEXT    NOT NULL,
	name          TEXT    NOT NULL DEFAULT '',
	password_hash TEXT,
	google_sub    TEXT    UNIQUE,
	sso_sub       TEXT,
	is_admin      BOOLEAN NOT NULL DEFAULT FALSE,
	created_at    BIGINT  NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users (lower(email));
CREATE TABLE IF NOT EXISTS sessions (
	token_hash TEXT   PRIMARY KEY,
	user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	expires_at BIGINT NOT NULL,
	created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS invites (
	id         BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
	email      TEXT   NOT NULL,
	token_hash TEXT   NOT NULL UNIQUE,
	created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
	created_at BIGINT NOT NULL,
	expires_at BIGINT NOT NULL,
	used_at    BIGINT
);
CREATE INDEX IF NOT EXISTS invites_email ON invites (lower(email));
CREATE TABLE IF NOT EXISTS projects (
	id         TEXT   PRIMARY KEY,
	user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	name       TEXT   NOT NULL,
	data       TEXT   NOT NULL,
	thumbnail  TEXT   NOT NULL DEFAULT '',
	version    BIGINT NOT NULL DEFAULT 1,
	created_at BIGINT NOT NULL,
	updated_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS projects_user ON projects(user_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS assets (
	id         TEXT   PRIMARY KEY,
	user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	name       TEXT   NOT NULL,
	meta       TEXT   NOT NULL,
	created_at BIGINT NOT NULL,
	updated_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS assets_user ON assets(user_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS asset_files (
	asset_id TEXT   NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
	pos      INTEGER NOT NULL,
	name     TEXT   NOT NULL,
	size     BIGINT NOT NULL,
	data     BYTEA  NOT NULL,
	PRIMARY KEY (asset_id, name)
);
CREATE TABLE IF NOT EXISTS textures (
	id         TEXT    PRIMARY KEY,
	user_id    BIGINT  NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	name       TEXT    NOT NULL,
	size       INTEGER NOT NULL,
	meters     DOUBLE PRECISION NOT NULL,
	thumb      TEXT    NOT NULL,
	diffuse    BYTEA    NOT NULL,
	normal     BYTEA    NOT NULL,
	specular   BYTEA    NOT NULL,
	created_at BIGINT  NOT NULL,
	updated_at BIGINT  NOT NULL
);
CREATE INDEX IF NOT EXISTS textures_user ON textures(user_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS parts (
	id         TEXT    PRIMARY KEY,
	user_id    BIGINT  NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	name       TEXT    NOT NULL,
	info       TEXT    NOT NULL DEFAULT '{}',
	data       TEXT    NOT NULL,
	shared     BOOLEAN NOT NULL DEFAULT FALSE,
	created_at BIGINT  NOT NULL,
	updated_at BIGINT  NOT NULL
);
CREATE INDEX IF NOT EXISTS parts_user ON parts(user_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS mods (
	id         TEXT    PRIMARY KEY,
	user_id    BIGINT  NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	name       TEXT    NOT NULL,
	data       TEXT    NOT NULL DEFAULT '{}',
	version    BIGINT  NOT NULL DEFAULT 1,
	created_at BIGINT  NOT NULL,
	updated_at BIGINT  NOT NULL
);
CREATE INDEX IF NOT EXISTS mods_user ON mods(user_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS mod_items (
	mod_id TEXT             NOT NULL REFERENCES mods(id) ON DELETE CASCADE,
	id     TEXT             NOT NULL,
	pos    INTEGER          NOT NULL,
	kind   TEXT             NOT NULL,
	ref_id TEXT             NOT NULL,
	type   TEXT             NOT NULL DEFAULT '',
	x      DOUBLE PRECISION NOT NULL DEFAULT 0,
	z      DOUBLE PRECISION NOT NULL DEFAULT 0,
	rot    DOUBLE PRECISION NOT NULL DEFAULT 0,
	y      DOUBLE PRECISION NOT NULL DEFAULT 0,
	PRIMARY KEY (mod_id, id)
);
CREATE INDEX IF NOT EXISTS mod_items_ref ON mod_items(kind, ref_id);
CREATE TABLE IF NOT EXISTS project_models (
	project_id TEXT    PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
	version    BIGINT  NOT NULL,
	obj        BYTEA   NOT NULL,
	mtl        BYTEA   NOT NULL,
	mod_zip    BYTEA   NOT NULL,
	updated_at BIGINT  NOT NULL
);
CREATE TABLE IF NOT EXISTS mod_packages (
	mod_id     TEXT    PRIMARY KEY REFERENCES mods(id) ON DELETE CASCADE,
	version    BIGINT  NOT NULL,
	zip        BYTEA   NOT NULL,
	updated_at BIGINT  NOT NULL,
	rev        BIGINT  NOT NULL DEFAULT 1,
	obj        BYTEA   NOT NULL DEFAULT ''::bytea,
	mtl        BYTEA   NOT NULL DEFAULT ''::bytea
);
CREATE TABLE IF NOT EXISTS folders (
	user_id    BIGINT  NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	name       TEXT    NOT NULL,
	created_at BIGINT  NOT NULL,
	PRIMARY KEY (user_id, name)
);
CREATE TABLE IF NOT EXISTS api_tokens (
	id           TEXT    PRIMARY KEY,
	user_id      BIGINT  NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	name         TEXT    NOT NULL,
	token_hash   TEXT    NOT NULL UNIQUE,
	prefix       TEXT    NOT NULL,
	created_at   BIGINT  NOT NULL,
	last_used_at BIGINT
);
CREATE INDEX IF NOT EXISTS api_tokens_user ON api_tokens(user_id);
CREATE TABLE IF NOT EXISTS templates (
	id         TEXT    PRIMARY KEY,
	kind       TEXT    NOT NULL,
	name       TEXT    NOT NULL,
	blurb      TEXT    NOT NULL DEFAULT '',
	settings   TEXT    NOT NULL DEFAULT '{}',
	thumbnail  TEXT    NOT NULL DEFAULT '',
	suggestion TEXT,
	project_id TEXT    NOT NULL DEFAULT '',
	published  BOOLEAN NOT NULL DEFAULT FALSE,
	created_by BIGINT  REFERENCES users(id) ON DELETE SET NULL,
	created_at BIGINT  NOT NULL,
	updated_at BIGINT  NOT NULL
);
CREATE TABLE IF NOT EXISTS template_photos (
	template_id TEXT    NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
	pos         INTEGER NOT NULL,
	type        TEXT    NOT NULL,
	data        BYTEA   NOT NULL,
	PRIMARY KEY (template_id, pos)
);
`

// IsPostgresURL reports whether dsn is a Postgres connection URL (postgres:// or postgresql://).
func IsPostgresURL(dsn string) bool {
	l := strings.ToLower(strings.TrimSpace(dsn))
	return strings.HasPrefix(l, "postgres://") || strings.HasPrefix(l, "postgresql://")
}

// Open opens (and creates the tables in, if needed) the database: a Postgres URL
// (postgres://user:pass@host:5432/db) or the path of a SQLite file. Use ":memory:" for tests.
func Open(dsn string) (*Store, error) {
	if IsPostgresURL(dsn) {
		return openPostgres(dsn)
	}
	return openSQLite(dsn)
}

// projectIndexes are made after the columns they use are added: the buildings of a folder, and one building for each source id in a folder
// (what makes generating the same id twice, even at the same moment, one building).
var projectIndexes = [2]string{
	`CREATE INDEX IF NOT EXISTS projects_folder ON projects(user_id, folder)`,
	`CREATE UNIQUE INDEX IF NOT EXISTS projects_source ON projects(user_id, folder, source_id) WHERE source_id <> ''`,
}

func openPostgres(url string) (*Store, error) {
	db, err := sql.Open("pgx", url)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(10)
	db.SetConnMaxIdleTime(5 * time.Minute)
	s := &Store{db: db, dialect: postgres, Now: time.Now}
	// Several API pods may start at once: the advisory lock makes them create the tables one at a time.
	err = s.inTx(context.Background(), func(tx *txx) error {
		if _, err := tx.exec(context.Background(), `SELECT pg_advisory_xact_lock(7340211)`); err != nil {
			return err
		}
		if err := execAll(context.Background(), tx.Tx, schemaPostgres); err != nil {
			return err
		}
		if _, err := tx.exec(context.Background(), `ALTER TABLE assets ADD COLUMN IF NOT EXISTS shared BOOLEAN NOT NULL DEFAULT FALSE`); err != nil {
			return err
		}
		if _, err := tx.exec(context.Background(), `ALTER TABLE project_models ADD COLUMN IF NOT EXISTS export_zip BYTEA NOT NULL DEFAULT ''::bytea`); err != nil {
			return err
		}
		for _, q := range []string{
			`ALTER TABLE projects ADD COLUMN IF NOT EXISTS folder TEXT NOT NULL DEFAULT ''`,
			`ALTER TABLE projects ADD COLUMN IF NOT EXISTS source_id TEXT NOT NULL DEFAULT ''`,
			`ALTER TABLE projects ADD COLUMN IF NOT EXISTS generated_version BIGINT NOT NULL DEFAULT 0`,
			`ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS can_write BOOLEAN NOT NULL DEFAULT FALSE`,
			`ALTER TABLE users ADD COLUMN IF NOT EXISTS sso_sub TEXT`,
			`ALTER TABLE mod_items ADD COLUMN IF NOT EXISTS y DOUBLE PRECISION NOT NULL DEFAULT 0`,
			`ALTER TABLE mods ADD COLUMN IF NOT EXISTS folder TEXT NOT NULL DEFAULT ''`,
			`ALTER TABLE assets ADD COLUMN IF NOT EXISTS folder TEXT NOT NULL DEFAULT ''`,
			`ALTER TABLE textures ADD COLUMN IF NOT EXISTS folder TEXT NOT NULL DEFAULT ''`,
			`ALTER TABLE mods ADD COLUMN IF NOT EXISTS thumbnail TEXT NOT NULL DEFAULT ''`,
			`ALTER TABLE mod_packages ADD COLUMN IF NOT EXISTS rev BIGINT NOT NULL DEFAULT 1`,
			`ALTER TABLE mod_packages ADD COLUMN IF NOT EXISTS obj BYTEA NOT NULL DEFAULT ''::bytea`,
			`ALTER TABLE mod_packages ADD COLUMN IF NOT EXISTS mtl BYTEA NOT NULL DEFAULT ''::bytea`,
			`CREATE UNIQUE INDEX IF NOT EXISTS users_sso_sub ON users (sso_sub)`,
			projectIndexes[0], projectIndexes[1],
		} {
			if _, err := tx.exec(context.Background(), q); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		db.Close()
		return nil, fmt.Errorf("creating schema: %w", err)
	}
	return s, nil
}

type execer interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}

// execAll runs the ;-separated statements in script one by one.
func execAll(ctx context.Context, db execer, script string) error {
	for _, stmt := range strings.Split(script, ";") {
		if strings.TrimSpace(stmt) == "" {
			continue
		}
		if _, err := db.ExecContext(ctx, stmt); err != nil {
			return err
		}
	}
	return nil
}

func openSQLite(path string) (*Store, error) {
	dsn := "file:" + path + "?_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)"
	if path != ":memory:" {
		dsn += "&_pragma=journal_mode(WAL)"
	}
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, err
	}
	// One connection: SQLite allows one writer anyway, and ":memory:" needs a single connection.
	db.SetMaxOpenConns(1)
	if err := execAll(context.Background(), db, schemaSQLite); err != nil {
		db.Close()
		return nil, fmt.Errorf("creating schema: %w", err)
	}
	if err := addColumnSQLite(db, "assets", "shared", "INTEGER NOT NULL DEFAULT 0"); err != nil {
		db.Close()
		return nil, fmt.Errorf("updating schema: %w", err)
	}
	if err := addColumnSQLite(db, "project_models", "export_zip", "BLOB NOT NULL DEFAULT x''"); err != nil {
		db.Close()
		return nil, fmt.Errorf("updating schema: %w", err)
	}
	for _, c := range [][3]string{{"projects", "folder", "TEXT NOT NULL DEFAULT ''"}, {"assets", "folder", "TEXT NOT NULL DEFAULT ''"}, {"textures", "folder", "TEXT NOT NULL DEFAULT ''"}, {"projects", "source_id", "TEXT NOT NULL DEFAULT ''"},
		{"projects", "generated_version", "INTEGER NOT NULL DEFAULT 0"}, {"api_tokens", "can_write", "INTEGER NOT NULL DEFAULT 0"}, {"users", "sso_sub", "TEXT"}, {"mod_items", "y", "REAL NOT NULL DEFAULT 0"}, {"mods", "folder", "TEXT NOT NULL DEFAULT ''"}, {"mods", "thumbnail", "TEXT NOT NULL DEFAULT ''"},
		{"mod_packages", "rev", "INTEGER NOT NULL DEFAULT 1"}, {"mod_packages", "obj", "BLOB NOT NULL DEFAULT x''"}, {"mod_packages", "mtl", "BLOB NOT NULL DEFAULT x''"}} {
		if err := addColumnSQLite(db, c[0], c[1], c[2]); err != nil {
			db.Close()
			return nil, fmt.Errorf("updating schema: %w", err)
		}
	}
	// SQLite cannot add a UNIQUE column, so the index does it (several NULLs are fine).
	for _, q := range append([]string{`CREATE UNIQUE INDEX IF NOT EXISTS users_sso_sub ON users (sso_sub)`}, projectIndexes[:]...) {
		if _, err := db.Exec(q); err != nil {
			db.Close()
			return nil, fmt.Errorf("updating schema: %w", err)
		}
	}
	return &Store{db: db, dialect: sqlite, Now: time.Now}, nil
}

// addColumnSQLite adds a column to a table that doesn't have it yet (SQLite has no ADD COLUMN IF NOT EXISTS).
func addColumnSQLite(db *sql.DB, table, column, def string) error {
	var n int
	if err := db.QueryRow(`SELECT count(*) FROM pragma_table_info(?) WHERE name = ?`, table, column).Scan(&n); err != nil || n > 0 {
		return err
	}
	_, err := db.Exec(`ALTER TABLE ` + table + ` ADD COLUMN ` + column + ` ` + def)
	return err
}

// rebind turns ? placeholders (outside quoted strings) into $1, $2, ... for Postgres.
func rebind(d dialect, q string) string {
	if d != postgres {
		return q
	}
	var b strings.Builder
	n, quoted := 0, false
	for _, r := range q {
		switch {
		case r == '\'':
			quoted = !quoted
			b.WriteRune(r)
		case r == '?' && !quoted:
			n++
			fmt.Fprintf(&b, "$%d", n)
		default:
			b.WriteRune(r)
		}
	}
	return b.String()
}

func (s *Store) exec(ctx context.Context, q string, args ...any) (sql.Result, error) {
	return s.db.ExecContext(ctx, rebind(s.dialect, q), args...)
}
func (s *Store) queryRow(ctx context.Context, q string, args ...any) *sql.Row {
	return s.db.QueryRowContext(ctx, rebind(s.dialect, q), args...)
}
func (s *Store) query(ctx context.Context, q string, args ...any) (*sql.Rows, error) {
	return s.db.QueryContext(ctx, rebind(s.dialect, q), args...)
}

// txx is a transaction that rewrites placeholders like Store does.
type txx struct {
	*sql.Tx
	dialect dialect
}

func (t *txx) exec(ctx context.Context, q string, args ...any) (sql.Result, error) {
	return t.ExecContext(ctx, rebind(t.dialect, q), args...)
}
func (t *txx) query(ctx context.Context, q string, args ...any) (*sql.Rows, error) {
	return t.QueryContext(ctx, rebind(t.dialect, q), args...)
}
func (t *txx) queryRow(ctx context.Context, q string, args ...any) *sql.Row {
	return t.QueryRowContext(ctx, rebind(t.dialect, q), args...)
}

func (s *Store) begin(ctx context.Context) (*txx, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	return &txx{Tx: tx, dialect: s.dialect}, nil
}

// inTx runs fn in a transaction and commits it if fn returns nil.
func (s *Store) inTx(ctx context.Context, fn func(tx *txx) error) error {
	tx, err := s.begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := fn(tx); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) Close() error { return s.db.Close() }

func (s *Store) ms() int64 { return s.Now().UnixMilli() }

// uniqueViolation reports whether err is a unique constraint violation, and on what
// (the SQLite message names the column, Postgres the constraint or index).
func uniqueViolation(err error) (what string, ok bool) {
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" {
		return pg.ConstraintName, true
	}
	if err != nil && strings.Contains(err.Error(), "UNIQUE constraint failed") {
		return err.Error(), true
	}
	return "", false
}

func isUnique(err error) bool { _, ok := uniqueViolation(err); return ok }

func nullStr(v string) sql.NullString { return sql.NullString{String: v, Valid: v != ""} }

/* ---------- Users ---------- */

type User struct {
	ID          int64     `json:"id"`
	Email       string    `json:"email"`
	Name        string    `json:"name"`
	IsAdmin     bool      `json:"isAdmin"`
	HasPassword bool      `json:"hasPassword"`
	HasGoogle   bool      `json:"hasGoogle"`
	HasSSO      bool      `json:"hasSSO"`
	CreatedAt   time.Time `json:"createdAt"`
}

type NewUser struct {
	Email        string
	Name         string
	PasswordHash string
	GoogleSub    string
	SSOSub       string // the id the map app gives the user
	IsAdmin      bool
}

const userCols = "id, email, name, password_hash, google_sub, sso_sub, is_admin, created_at"

type scanner interface{ Scan(dest ...any) error }

func scanUser(row scanner) (User, string, error) {
	var u User
	var hash, sub, sso sql.NullString
	var created int64
	err := row.Scan(&u.ID, &u.Email, &u.Name, &hash, &sub, &sso, &u.IsAdmin, &created)
	if errors.Is(err, sql.ErrNoRows) {
		return User{}, "", ErrNotFound
	}
	if err != nil {
		return User{}, "", err
	}
	u.HasPassword = hash.Valid && hash.String != ""
	u.HasGoogle = sub.Valid && sub.String != ""
	u.HasSSO = sso.Valid && sso.String != ""
	u.CreatedAt = time.UnixMilli(created)
	return u, hash.String, nil
}

// CreateUser adds a user. If inviteID is not 0, the invite is marked used in
// the same transaction, and the user is not created if the invite is gone.
func (s *Store) CreateUser(ctx context.Context, nu NewUser, inviteID int64) (User, error) {
	tx, err := s.begin(ctx)
	if err != nil {
		return User{}, err
	}
	defer tx.Rollback()
	now := s.ms()
	if inviteID != 0 {
		res, err := tx.exec(ctx, `UPDATE invites SET used_at = ? WHERE id = ? AND used_at IS NULL AND expires_at > ?`, now, inviteID, now)
		if err != nil {
			return User{}, err
		}
		if n, _ := res.RowsAffected(); n != 1 {
			return User{}, ErrNotFound
		}
	}
	var id int64
	err = tx.queryRow(ctx, `INSERT INTO users (email, name, password_hash, google_sub, sso_sub, is_admin, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		nu.Email, nu.Name, nullStr(nu.PasswordHash), nullStr(nu.GoogleSub), nullStr(nu.SSOSub), nu.IsAdmin, now).Scan(&id)
	if what, ok := uniqueViolation(err); ok {
		if strings.Contains(what, "email") {
			return User{}, ErrEmailTaken
		}
		return User{}, ErrConflict
	}
	if err != nil {
		return User{}, err
	}
	u, _, err := scanUser(tx.queryRow(ctx, `SELECT `+userCols+` FROM users WHERE id = ?`, id))
	if err != nil {
		return User{}, err
	}
	return u, tx.Commit()
}

// UserByEmail returns the user and their password hash ("" if they have none).
func (s *Store) UserByEmail(ctx context.Context, email string) (User, string, error) {
	return scanUser(s.queryRow(ctx, `SELECT `+userCols+` FROM users WHERE lower(email) = lower(?)`, email))
}

func (s *Store) UserByID(ctx context.Context, id int64) (User, error) {
	u, _, err := scanUser(s.queryRow(ctx, `SELECT `+userCols+` FROM users WHERE id = ?`, id))
	return u, err
}

func (s *Store) UserByGoogleSub(ctx context.Context, sub string) (User, error) {
	u, _, err := scanUser(s.queryRow(ctx, `SELECT `+userCols+` FROM users WHERE google_sub = ?`, sub))
	return u, err
}

func (s *Store) LinkGoogle(ctx context.Context, userID int64, sub string) error {
	res, err := s.exec(ctx, `UPDATE users SET google_sub = ? WHERE id = ?`, sub, userID)
	if isUnique(err) {
		return ErrConflict
	}
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n != 1 {
		return ErrNotFound
	}
	return nil
}

// UserBySSOSub finds the user the map app knows by that id.
func (s *Store) UserBySSOSub(ctx context.Context, sub string) (User, error) {
	u, _, err := scanUser(s.queryRow(ctx, `SELECT `+userCols+` FROM users WHERE sso_sub = ?`, sub))
	return u, err
}

// LinkSSO ties a user to the map app's id for them.
func (s *Store) LinkSSO(ctx context.Context, userID int64, sub string) error {
	res, err := s.exec(ctx, `UPDATE users SET sso_sub = ? WHERE id = ?`, sub, userID)
	if isUnique(err) {
		return ErrConflict
	}
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n != 1 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) CountUsers(ctx context.Context) (int, error) {
	var n int
	err := s.queryRow(ctx, `SELECT COUNT(*) FROM users`).Scan(&n)
	return n, err
}

/* ---------- Sessions ---------- */

func (s *Store) CreateSession(ctx context.Context, userID int64, tokenHash string, expires time.Time) error {
	_, err := s.exec(ctx, `INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`,
		tokenHash, userID, expires.UnixMilli(), s.ms())
	return err
}

// SessionUser returns the user of a session that hasn't expired.
func (s *Store) SessionUser(ctx context.Context, tokenHash string) (User, error) {
	u, _, err := scanUser(s.queryRow(ctx, `SELECT u.id, u.email, u.name, u.password_hash, u.google_sub, u.sso_sub, u.is_admin, u.created_at
		FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`, tokenHash, s.ms()))
	return u, err
}

func (s *Store) DeleteSession(ctx context.Context, tokenHash string) error {
	_, err := s.exec(ctx, `DELETE FROM sessions WHERE token_hash = ?`, tokenHash)
	return err
}

func (s *Store) DeleteExpiredSessions(ctx context.Context) (int64, error) {
	res, err := s.exec(ctx, `DELETE FROM sessions WHERE expires_at <= ?`, s.ms())
	if err != nil {
		return 0, err
	}
	return res.RowsAffected()
}

/* ---------- Invites ---------- */

type Invite struct {
	ID        int64      `json:"id"`
	Email     string     `json:"email"`
	CreatedAt time.Time  `json:"createdAt"`
	ExpiresAt time.Time  `json:"expiresAt"`
	UsedAt    *time.Time `json:"usedAt,omitempty"`
}

const inviteCols = "id, email, created_at, expires_at, used_at"

func scanInvite(row scanner) (Invite, error) {
	var inv Invite
	var created, expires int64
	var used sql.NullInt64
	err := row.Scan(&inv.ID, &inv.Email, &created, &expires, &used)
	if errors.Is(err, sql.ErrNoRows) {
		return Invite{}, ErrNotFound
	}
	if err != nil {
		return Invite{}, err
	}
	inv.CreatedAt, inv.ExpiresAt = time.UnixMilli(created), time.UnixMilli(expires)
	if used.Valid {
		t := time.UnixMilli(used.Int64)
		inv.UsedAt = &t
	}
	return inv, nil
}

// CreateInvite adds an invite for email, replacing any open invite for it.
func (s *Store) CreateInvite(ctx context.Context, email, tokenHash string, createdBy int64, expires time.Time) (Invite, error) {
	tx, err := s.begin(ctx)
	if err != nil {
		return Invite{}, err
	}
	defer tx.Rollback()
	if _, err := tx.exec(ctx, `DELETE FROM invites WHERE lower(email) = lower(?) AND used_at IS NULL`, email); err != nil {
		return Invite{}, err
	}
	var id int64
	err = tx.queryRow(ctx, `INSERT INTO invites (email, token_hash, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?) RETURNING id`,
		email, tokenHash, createdBy, s.ms(), expires.UnixMilli()).Scan(&id)
	if err != nil {
		return Invite{}, err
	}
	inv, err := scanInvite(tx.queryRow(ctx, `SELECT `+inviteCols+` FROM invites WHERE id = ?`, id))
	if err != nil {
		return Invite{}, err
	}
	return inv, tx.Commit()
}

// InviteByToken returns an unused, unexpired invite.
func (s *Store) InviteByToken(ctx context.Context, tokenHash string) (Invite, error) {
	return scanInvite(s.queryRow(ctx, `SELECT `+inviteCols+` FROM invites WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?`, tokenHash, s.ms()))
}

// OpenInviteForEmail returns the newest unused, unexpired invite for email.
func (s *Store) OpenInviteForEmail(ctx context.Context, email string) (Invite, error) {
	return scanInvite(s.queryRow(ctx, `SELECT `+inviteCols+` FROM invites WHERE lower(email) = lower(?) AND used_at IS NULL AND expires_at > ? ORDER BY created_at DESC LIMIT 1`, email, s.ms()))
}

func (s *Store) ListInvites(ctx context.Context) ([]Invite, error) {
	rows, err := s.query(ctx, `SELECT `+inviteCols+` FROM invites ORDER BY created_at DESC, id DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []Invite{}
	for rows.Next() {
		inv, err := scanInvite(rows)
		if err != nil {
			return nil, err
		}
		list = append(list, inv)
	}
	return list, rows.Err()
}

func (s *Store) DeleteInvite(ctx context.Context, id int64) error {
	res, err := s.exec(ctx, `DELETE FROM invites WHERE id = ?`, id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n != 1 {
		return ErrNotFound
	}
	return nil
}

/* ---------- Projects ---------- */

type ProjectSummary struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Thumbnail string    `json:"thumbnail"`
	Version   int64     `json:"version"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
	// Kind is the kind of building (data.kind, "" when it's missing or not text);
	// only set by ListProjects, so the list can group buildings without loading their data.
	Kind string `json:"kind,omitempty"`
	// ModelVersion is the version the stored model files (see Model) were made from; 0: the building has none yet.
	ModelVersion int64 `json:"modelVersion"`
	// Folder groups buildings, in the app and for the API (the name of a map); "" is no folder.
	Folder string `json:"folder"`
	// SourceID is the id a program gave a building it generated (an OSM id), unique within a folder; "" for a building made in the editor.
	SourceID string `json:"sourceId,omitempty"`
	// Generated: made by a program through the API. Edited: a person has changed it since (the version is past the generated one),
	// so generating it again leaves it alone.
	Generated bool `json:"generated,omitempty"`
	Edited    bool `json:"edited,omitempty"`

	genVersion int64 // the version the last generation made (0: not generated)
}

// setGenerated notes the version a program last generated it at, and with it whether a person has changed it since.
func (p *ProjectSummary) setGenerated(gen int64) {
	p.genVersion, p.Generated, p.Edited = gen, gen > 0, gen > 0 && p.Version > gen
}

type Project struct {
	ProjectSummary
	Data json.RawMessage `json:"data"`
}

// ProjectUpdate holds the fields to change; nil or empty fields are left alone.
type ProjectUpdate struct {
	Name      *string
	Data      json.RawMessage
	Thumbnail *string
	Folder    *string // "" takes it out of its folder
}

func newID() string {
	b := make([]byte, 10)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return strings.ToLower(base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(b))
}

func scanProject(row scanner) (Project, error) {
	var p Project
	var data string
	var created, updated int64
	var gen int64
	err := row.Scan(&p.ID, &p.Name, &p.Thumbnail, &p.Version, &created, &updated, &data, &p.ModelVersion, &p.Folder, &p.SourceID, &gen)
	if errors.Is(err, sql.ErrNoRows) {
		return Project{}, ErrNotFound
	}
	if err != nil {
		return Project{}, err
	}
	p.CreatedAt, p.UpdatedAt = time.UnixMilli(created), time.UnixMilli(updated)
	p.setGenerated(gen)
	p.Data = json.RawMessage(data)
	return p, nil
}

const projectCols = "id, name, thumbnail, version, created_at, updated_at, data, " + modelVersionSQL + ", folder, source_id, generated_version"

// the version of the building's stored model, 0 without one
const modelVersionSQL = "COALESCE((SELECT m.version FROM project_models m WHERE m.project_id = projects.id), 0)"

func (s *Store) CreateProject(ctx context.Context, userID int64, name string, data json.RawMessage) (Project, error) {
	return s.insertProject(ctx, userID, name, data, "", "")
}

func (s *Store) insertProject(ctx context.Context, userID int64, name string, data json.RawMessage, thumbnail, folder string) (Project, error) {
	id, now := newID(), s.ms()
	_, err := s.exec(ctx, `INSERT INTO projects (id, user_id, name, data, thumbnail, folder, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
		id, userID, name, string(data), thumbnail, folder, now, now)
	if err != nil {
		return Project{}, err
	}
	return s.GetProject(ctx, userID, id)
}

// ListProjects returns a user's projects, the last edited first.
func (s *Store) ListProjects(ctx context.Context, userID int64) ([]ProjectSummary, error) {
	return s.listProjects(ctx, ``, userID)
}

// ListProjectsIn returns a user's projects in one folder ("" is the ones in no folder), the last edited first.
func (s *Store) ListProjectsIn(ctx context.Context, userID int64, folder string) ([]ProjectSummary, error) {
	return s.listProjects(ctx, ` AND folder = ?`, userID, folder)
}

func (s *Store) listProjects(ctx context.Context, where string, args ...any) ([]ProjectSummary, error) {
	// data is always a JSON object (the API checks it), stored as text in both databases.
	kind := `CASE WHEN json_type(data, '$.kind') = 'text' THEN json_extract(data, '$.kind') ELSE '' END`
	if s.dialect == postgres {
		kind = `CASE WHEN jsonb_typeof(data::jsonb -> 'kind') = 'string' THEN data::jsonb ->> 'kind' ELSE '' END`
	}
	rows, err := s.query(ctx, `SELECT id, name, thumbnail, version, created_at, updated_at, `+kind+`, `+modelVersionSQL+`, folder, source_id, generated_version FROM projects WHERE user_id = ?`+where+` ORDER BY updated_at DESC, id`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []ProjectSummary{}
	for rows.Next() {
		var p ProjectSummary
		var created, updated, gen int64
		if err := rows.Scan(&p.ID, &p.Name, &p.Thumbnail, &p.Version, &created, &updated, &p.Kind, &p.ModelVersion, &p.Folder, &p.SourceID, &gen); err != nil {
			return nil, err
		}
		p.CreatedAt, p.UpdatedAt = time.UnixMilli(created), time.UnixMilli(updated)
		p.setGenerated(gen)
		list = append(list, p)
	}
	return list, rows.Err()
}

// A Folder is a name buildings are grouped under (a map) and how many are in it.
type Folder struct {
	Name  string `json:"name"`
	Count int    `json:"count"`
}

// ListFolders returns the folders a user has buildings in, by name. A folder exists while a building is in it.
func (s *Store) ListFolders(ctx context.Context, userID int64) ([]Folder, error) {
	rows, err := s.query(ctx, `SELECT folder, COUNT(*) FROM projects WHERE user_id = ? AND folder <> '' GROUP BY folder ORDER BY folder`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []Folder{}
	for rows.Next() {
		var f Folder
		if err := rows.Scan(&f.Name, &f.Count); err != nil {
			return nil, err
		}
		list = append(list, f)
	}
	return list, rows.Err()
}

// RenameFolder gives every building of the user's in folder from the name to and says how many. ErrNotFound when from holds nothing, ErrConflict when
// to already holds something (two maps are not merged: their source ids could clash). Only the folder changes: not the version, so a generated
// building is still not an edited one and generating it again in the new folder updates it.
func (s *Store) RenameFolder(ctx context.Context, userID int64, from, to string) (int, error) {
	var n int
	err := s.inTx(ctx, func(tx *txx) error {
		var inTo int
		if err := tx.queryRow(ctx, `SELECT (SELECT COUNT(*) FROM projects WHERE user_id = ? AND folder = ?) + (SELECT COUNT(*) FROM mods WHERE user_id = ? AND folder = ?) + (SELECT COUNT(*) FROM assets WHERE user_id = ? AND folder = ?) + (SELECT COUNT(*) FROM textures WHERE user_id = ? AND folder = ?)`, userID, to, userID, to, userID, to, userID, to).Scan(&inTo); err != nil {
			return err
		}
		if inTo > 0 {
			return ErrConflict
		}
		res, err := tx.exec(ctx, `UPDATE projects SET folder = ? WHERE user_id = ? AND folder = ?`, to, userID, from)
		if err != nil {
			return err
		}
		c, err := res.RowsAffected()
		if err != nil {
			return err
		}
		resMods, err := tx.exec(ctx, `UPDATE mods SET folder = ? WHERE user_id = ? AND folder = ?`, to, userID, from)
		if err != nil {
			return err
		}
		cm, err := resMods.RowsAffected()
		if err != nil {
			return err
		}
		// (items and textures follow too; they count for "found" but not in the number the map programs are told: that is of buildings)
		for _, table := range []string{"assets", "textures"} {
			r, err := tx.exec(ctx, `UPDATE `+table+` SET folder = ? WHERE user_id = ? AND folder = ?`, to, userID, from)
			if err != nil {
				return err
			}
			k, err := r.RowsAffected()
			if err != nil {
				return err
			}
			cm += k
		}
		// (a folder that was made: an empty one with the new name is in the way, and the old name moves)
		if _, err := tx.exec(ctx, `DELETE FROM folders WHERE user_id = ? AND name = ?`, userID, to); err != nil {
			return err
		}
		resMade, err := tx.exec(ctx, `UPDATE folders SET name = ? WHERE user_id = ? AND name = ?`, to, userID, from)
		if err != nil {
			return err
		}
		cf, err := resMade.RowsAffected()
		if err != nil {
			return err
		}
		if c == 0 && cm == 0 && cf == 0 {
			return ErrNotFound
		}
		n = int(c)
		return nil
	})
	return n, err
}

// GetProject returns a project if it belongs to userID, else ErrNotFound.
func (s *Store) GetProject(ctx context.Context, userID int64, id string) (Project, error) {
	return scanProject(s.queryRow(ctx, `SELECT `+projectCols+` FROM projects WHERE id = ? AND user_id = ?`, id, userID))
}

// UpdateProject changes a project. If ifVersion is not 0 and the project is at
// another version, nothing changes and the current project is returned with ErrConflict.
func (s *Store) UpdateProject(ctx context.Context, userID int64, id string, u ProjectUpdate, ifVersion int64) (Project, error) {
	tx, err := s.begin(ctx)
	if err != nil {
		return Project{}, err
	}
	defer tx.Rollback()
	sel := `SELECT ` + projectCols + ` FROM projects WHERE id = ? AND user_id = ?`
	if s.dialect == postgres {
		sel += " FOR UPDATE" // two saves at once: the second waits, then sees the new version
	}
	cur, err := scanProject(tx.queryRow(ctx, sel, id, userID))
	if err != nil {
		return Project{}, err
	}
	if ifVersion != 0 && ifVersion != cur.Version {
		return cur, ErrConflict
	}
	if u.Name != nil {
		cur.Name = *u.Name
	}
	if len(u.Data) > 0 {
		cur.Data = u.Data
	}
	if u.Thumbnail != nil {
		cur.Thumbnail = *u.Thumbnail
	}
	moveOnly := u.Folder != nil && u.Name == nil && len(u.Data) == 0 && u.Thumbnail == nil
	if u.Folder != nil {
		if cur.SourceID != "" && *u.Folder != cur.Folder {
			var clash int
			if err := tx.queryRow(ctx, `SELECT COUNT(*) FROM projects WHERE user_id = ? AND folder = ? AND source_id = ? AND id <> ?`, userID, *u.Folder, cur.SourceID, id).Scan(&clash); err != nil {
				return Project{}, err
			}
			if clash > 0 {
				return cur, ErrFolderClash
			}
		}
		cur.Folder = *u.Folder
	}
	if !moveOnly {
		cur.Version++
		cur.setGenerated(cur.genVersion) // (a person's save is past the generated version: edited)
	}
	now := s.ms()
	cur.UpdatedAt = time.UnixMilli(now)
	if _, err := tx.exec(ctx, `UPDATE projects SET name = ?, data = ?, thumbnail = ?, folder = ?, version = ?, updated_at = ? WHERE id = ?`,
		cur.Name, string(cur.Data), cur.Thumbnail, cur.Folder, cur.Version, now, id); err != nil {
		return Project{}, err
	}
	return cur, tx.Commit()
}

func (s *Store) DeleteProject(ctx context.Context, userID int64, id string) error {
	res, err := s.exec(ctx, `DELETE FROM projects WHERE id = ? AND user_id = ?`, id, userID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n != 1 {
		return ErrNotFound
	}
	return nil
}

// DuplicateProject copies a project (data and thumbnail) under a new name.
func (s *Store) DuplicateProject(ctx context.Context, userID int64, id, name string) (Project, error) {
	src, err := s.GetProject(ctx, userID, id)
	if err != nil {
		return Project{}, err
	}
	return s.insertProject(ctx, userID, name, src.Data, src.Thumbnail, src.Folder) // (a copy stays in the folder; it has no source id, so it is a building of its own)
}
