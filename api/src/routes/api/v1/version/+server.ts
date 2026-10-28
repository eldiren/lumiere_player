import { json } from "@sveltejs/kit";
import pkg from "../../../../../package.json";

// The release every client should be on. The desktop app compares it with its own version
// and, when this one is newer, fetches the matching GitHub release (tag `v<version>`).
// Read from package.json at build time so it can't drift the way an env var does.
export const GET = () => json({ version: pkg.version });
