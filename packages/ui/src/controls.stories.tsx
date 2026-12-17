import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { Button } from "./components/button";
import { Checkbox } from "./components/checkbox";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "./components/dialog";
export default { title: "iDoc/Controls" } satisfies Meta;
type Story = StoryObj;
export const Actions: Story = {
  render: () => (
    <div className="flex flex-wrap gap-3">
      <Button>Choose file</Button>
      <Button disabled>Analyzing…</Button>
      <Button variant="outline">Cancelar análise</Button>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Analyzing…")).toBeDisabled();
  },
};
export const Check: Story = {
  render: () => (
    <label className="flex items-center gap-3">
      <Checkbox />
      LGPD
    </label>
  ),
  play: async ({ canvas }) => {
    const c = canvas.getByRole("checkbox");
    await userEvent.tab();
    await expect(c).toHaveFocus();
    await userEvent.keyboard(" ");
    await expect(c).toBeChecked();
  },
};
export const Rules: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button>Rules</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Choose rules</DialogTitle>
        <DialogDescription>
          Select the types of data you want to mask.
        </DialogDescription>
        <p role="alert">
          A expressão regular é inválida. Verifique a regra e tente novamente.
        </p>
      </DialogContent>
    </Dialog>
  ),
  play: async ({ canvas, canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByText("Rules"));
    await expect(await screen.findByRole("dialog")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect(canvas.getByText("Rules")).toHaveFocus();
  },
};
export const DarkActions: Story = { ...Actions, parameters: { dark: true } };
export const DarkCheck: Story = { ...Check, parameters: { dark: true } };
export const DarkRules: Story = { ...Rules, parameters: { dark: true } };
