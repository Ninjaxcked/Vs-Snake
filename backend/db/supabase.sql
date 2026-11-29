-- Tablas del historial de partidas en Supabase (PostgreSQL).
-- Se ejecuta una vez en el SQL Editor de Supabase. Se puede repetir sin borrar datos.
-- Son las mismas tablas que crea GameRepository en SQLite.

CREATE TABLE IF NOT EXISTS public.games (
  id          BIGINT GENERATED ALWAYS AS IDENTITY,
  code        TEXT PRIMARY KEY,
  theme       TEXT NOT NULL,
  mode_type   TEXT NOT NULL CHECK (mode_type IN ('time', 'length')),
  mode_value  INTEGER NOT NULL,
  is_draw     BOOLEAN NOT NULL,
  started_at  TIMESTAMPTZ NOT NULL,
  ended_at    TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS public.game_players (
  game_code     TEXT NOT NULL REFERENCES public.games(code) ON DELETE CASCADE,
  position      INTEGER NOT NULL,
  nickname      TEXT NOT NULL,
  color         TEXT NOT NULL,
  length        INTEGER NOT NULL,
  food_eaten    INTEGER NOT NULL,
  poison_eaten  INTEGER NOT NULL,
  collisions    INTEGER NOT NULL,
  is_winner     BOOLEAN NOT NULL,
  PRIMARY KEY (game_code, nickname)
);

CREATE INDEX IF NOT EXISTS idx_games_ended_at ON public.games (ended_at);

-- Seguridad: con RLS activado y sin políticas, la API pública de Supabase no puede leer ni cambiar
-- estas tablas. El servidor del juego sí puede, porque se conecta como dueño de las tablas.
ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_players ENABLE ROW LEVEL SECURITY;

-- Además se quitan los permisos de los roles públicos de Supabase (si existen).
DO $$
DECLARE
  public_role TEXT;
BEGIN
  FOREACH public_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = public_role) THEN
      EXECUTE format('REVOKE ALL ON public.games, public.game_players FROM %I', public_role);
    END IF;
  END LOOP;
END
$$;
