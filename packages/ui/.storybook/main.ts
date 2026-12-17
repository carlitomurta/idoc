import type { StorybookConfig } from "@storybook/react-vite";
import tailwind from "@tailwindcss/vite";
const config: StorybookConfig = {
  framework: "@storybook/react-vite",
  stories: ["../src/**/*.stories.tsx"],
  viteFinal(config) {
    config.plugins?.push(tailwind());
    return config;
  },
};
export default config;
