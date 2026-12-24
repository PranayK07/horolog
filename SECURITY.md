# Security policy for the home deployment

This deployment is for one trusted owner. Follow [the home setup](docs/HOME.md). Keep ports private. Use an SSH tunnel or a private TLS proxy and the generated owner password. The app requires authentication on all web routes and on the API except its internal health check. Browser writes require a matching origin. The server cannot distinguish different people using the same password.

OAuth token encryption protects stored access and refresh tokens in a database-only disclosure. It does not protect against compromise of the API process or Docker host. Use encrypted disks and encrypted backups for calendar content. Never expose a development server or share a subscription link with credentials embedded in it.

Review security updates weekly. Pinned images require manual review when updates arrive. Keep secrets and real calendar data out of tests, logs and bug reports. Report issues privately to the repository owner. Use upstream's private reporting channel for issues in the original project.
