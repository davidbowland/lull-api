module.exports = {
  presets: [
    ['@babel/preset-env', { targets: { node: 'current' } }],
    // Elide imports used only as types, as esbuild does for the deployed bundle. Babel's default keeps
    // them, and src/types.ts re-exports aws-lambda, which has no runtime module to load.
    ['@babel/preset-typescript', { onlyRemoveTypeImports: false }],
  ],
}
