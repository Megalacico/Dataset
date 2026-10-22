DROP TABLE IF EXISTS registros;
DROP TABLE IF EXISTS analisis;

CREATE TABLE registros (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL,
  grado TEXT NOT NULL,
  observacion TEXT,
  creado TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE analisis (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  archivo TEXT,
  filas INTEGER,
  columnas INTEGER,
  creado TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_registros_creado ON registros (creado);
CREATE INDEX idx_analisis_creado ON analisis (creado);
