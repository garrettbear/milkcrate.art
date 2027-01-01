// Writes the page's text into build/index.html, so search engines and link
// previews see the content without running JavaScript. Runs after the build.
const fs = require("fs");
const path = require("path");

process.env.NODE_ENV = "production";

const babel = require("@babel/core");
const src = path.resolve(__dirname, "../src") + path.sep;
const plain = require.extensions[".js"];
require.extensions[".css"] = () => {};
require.extensions[".js"] = (module, file) => {
  if (!file.startsWith(src)) return plain(module, file);
  const { code } = babel.transformFileSync(file, {
    presets: [
      [require.resolve("@babel/preset-env"), { targets: { node: "current" }, modules: "commonjs" }],
      [require.resolve("@babel/preset-react"), { runtime: "automatic" }],
    ],
    babelrc: false,
    configFile: false,
  });
  return module._compile(code, file);
};

const React = require("react");
const { renderToString } = require("react-dom/server");
const App = require("../src/App").default;

const page = path.resolve(__dirname, "../build/index.html");
const html = fs.readFileSync(page, "utf8");
const slot = '<div id="root"></div>';
if (!html.includes(slot)) throw new Error("Could not find the root element in build/index.html");
const body = renderToString(React.createElement(React.StrictMode, null, React.createElement(App)));
fs.writeFileSync(page, html.replace(slot, () => `<div id="root">${body}</div>`));
console.log(`Prerendered ${body.length} characters into build/index.html`);
