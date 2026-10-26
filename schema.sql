-- Se puede ejecutar varias veces sin perder datos (no borra tablas existentes).
CREATE TABLE IF NOT EXISTS registros (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL,
  grado TEXT NOT NULL,
  observacion TEXT,
  creado TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS analisis (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  archivo TEXT,
  filas INTEGER,
  columnas INTEGER,
  creado TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Intentos fallidos de login del admin (para limitar fuerza bruta por IP).
CREATE TABLE IF NOT EXISTS intentos_login (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip TEXT NOT NULL,
  creado TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_registros_creado ON registros (creado);
CREATE INDEX IF NOT EXISTS idx_analisis_creado ON analisis (creado);
CREATE INDEX IF NOT EXISTS idx_intentos_ip ON intentos_login (ip, creado);
