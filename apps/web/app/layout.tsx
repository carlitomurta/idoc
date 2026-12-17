import "@fontsource-variable/manrope";
import "@idoc/ui/styles.css";
import "./page.css";
export const metadata = {
  title: "iDoc — Private document redaction",
  description:
    "Mask sensitive information in documents and images on your device.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
