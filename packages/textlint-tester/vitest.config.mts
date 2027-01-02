import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        // textlint-tester uses global `describe` and `it`
        globals: true,
        include: ["test/*.ts"]
    }
});
