import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        // GitHub Actions sets GITHUB_STEP_SUMMARY for every step.
        // Clear it so that tests using the github formatter do not write to the job summary of this repository.
        env: { GITHUB_STEP_SUMMARY: "" }
    }
});
