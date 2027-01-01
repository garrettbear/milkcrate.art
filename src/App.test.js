import { renderToString } from "react-dom/server";
import App from "./App";

// The page must render without a browser, because the build prerenders it
test("prerenders the content search engines need", () => {
  const html = renderToString(<App />);
  expect(html.match(/<h1/g)).toHaveLength(1);
  expect(html).toContain("milk crate");
  expect(html).toContain('id="waitlist"');
  expect(html).toContain('type="email"');
  expect(html.match(/<img(?![^>]*alt="[^"]+")/g)).toBeNull();
});
