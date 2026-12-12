-- Bootstrap only the local probe. Keep administrator access on the container socket.
\getenv probe_password POSTGRES_PASSWORD
CREATE ROLE trestel_health LOGIN PASSWORD :'probe_password';
ALTER ROLE postgres PASSWORD NULL;
