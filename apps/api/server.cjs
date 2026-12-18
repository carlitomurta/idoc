// The Vercel service entry must exist before the build generates the standalone bundle.
module.exports = require("./dist/server.cjs").default;
