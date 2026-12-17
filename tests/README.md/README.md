# Feature 4 — Observability Test

## Run

```powershell
npm test
```

## Expected implementation

- `docker-compose.yml` with `prometheus` and `grafana` services
- `prometheus/prometheus.yml` with `scrape_configs`
- `grafana/provisioning/datasources/datasource.yml` provisioning Prometheus
- no default Grafana administrator password

These tests are initially expected to fail until Feature 4 implementation files exist.
