# Docker infrastructure

The local PostgreSQL service is defined in [`compose.yaml`](../../compose.yaml) at the repository root, so that Docker Compose commands work from there. The [database operations guide](../../docs/database-operations.md) explains how to use it.

This directory is reserved for supporting files, such as Dockerfiles for the application processes and a controllable HTTP endpoint for demonstrating outages. Neither exists yet.
