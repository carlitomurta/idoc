import type { Preview } from "@storybook/react-vite";
import "../src/styles.css";
export default {
  decorators: [
    (Story, ctx) => {
      document.documentElement.classList.toggle("dark", !!ctx.parameters.dark);
      return (
        <div className="p-4">
          <Story />
        </div>
      );
    },
  ],
} satisfies Preview;
