import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        // GitHub Actions sets these variables for every step.
        // Clear them so that tests using the github formatter do not write to the job summary of this repository,
        // and so that a summary written by a test is the same inside and outside GitHub Actions.
        env: {
            GITHUB_STEP_SUMMARY: "",
            GITHUB_WORKSPACE: "",
            GITHUB_SERVER_URL: "",
            GITHUB_REPOSITORY: "",
            GITHUB_SHA: ""
        }
    }
});
