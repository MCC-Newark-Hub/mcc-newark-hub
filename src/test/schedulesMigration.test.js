// src/test/schedulesMigration.test.js
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Vitest runs from the repo root, like the other tests that read project files.
const sql = readFileSync("migrations/062_schedules_engine.sql", "utf8");
const TABLES = ["schedule_types", "schedule_positions", "schedule_people", "schedule_months", "schedule_assignments"];

describe("migration 062 — schedules engine", () => {
  it.each(TABLES)("creates %s with RLS disabled and browser grants", (t) => {
    expect(sql).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS ${t}\\b`));
    expect(sql).toMatch(new RegExp(`ALTER TABLE ${t} DISABLE ROW LEVEL SECURITY;`));
    expect(sql).toMatch(new RegExp(`GRANT ALL PRIVILEGES ON ${t} TO anon, authenticated, service_role;`));
  });

  it("keeps history when a person or a position is deleted", () => {
    expect(sql).toMatch(/position_id\s+uuid\s+REFERENCES schedule_positions\(id\) ON DELETE SET NULL/);
    expect(sql).toMatch(/person_id\s+uuid\s+REFERENCES schedule_people\(id\) ON DELETE SET NULL/);
    expect(sql).toMatch(/person_name\s+text\s+NOT NULL/);
  });

  it("seeds the six schedule types", () => {
    for (const slug of ["portaria", "flores", "professoras", "traducao", "som", "instrumentistas"]) {
      expect(sql).toContain(`('${slug}',`);
    }
  });

  it("keeps one deterministic Porta person per name, preferring the active one with most days (review finding)", () => {
    expect(sql).toMatch(/DISTINCT ON \(lower\(btrim\(w\.name\)\)\)/);
    expect(sql).toMatch(/ORDER BY lower\(btrim\(w\.name\)\), w\.is_active DESC, cardinality\(w\.days\) DESC, w\.created_at/);
    // assignments of a dropped duplicate still link to the person who was kept, by name
    expect(sql).toMatch(/COALESCE\(pe\.id, pn\.id\)/);
  });

  it("reads Flores dates whether the old column is date or text (review finding)", () => {
    const flores = sql.slice(sql.indexOf("DO $$"));
    expect(flores).not.toMatch(/[^:]service_date - \(/);
    expect(flores).toMatch(/service_date::date/);
  });

  it("copies Porta and Flores and runs in one transaction", () => {
    expect(sql).toMatch(/FROM door_workers/);
    expect(sql).toMatch(/FROM door_assignments/);
    expect(sql).toMatch(/to_regclass\('public\.schedule_rotations'\)/);
    expect(sql.trim().startsWith("--")).toBe(true);
    expect(sql).toMatch(/\nBEGIN;/);
    expect(sql).toMatch(/\nCOMMIT;/);
  });
});
