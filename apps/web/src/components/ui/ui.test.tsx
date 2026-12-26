import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from './alert-dialog';
import { Button, buttonVariants } from './button';
import { Checkbox } from './checkbox';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from './dialog';
import { Label } from './label';
import { Progress } from './progress';
import { Switch } from './switch';

describe('Button', () => {
  test('each variant has its own look, and own classes replace those of the variant', () => {
    const variants = ['default', 'secondary', 'outline', 'ghost', 'destructive', 'link'] as const;
    expect(new Set(variants.map((variant) => buttonVariants({ variant }))).size).toBe(6);

    render(<Button className="px-8">Save</Button>);
    const { classList } = screen.getByRole('button', { name: 'Save' });
    expect(classList.contains('px-8')).toBe(true);
    expect(classList.contains('px-4')).toBe(false);
  });

  test('does not submit a form unless told to', () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button>Cancel</Button>
        <Button type="submit">Save</Button>
      </form>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  test('a loading button keeps the focus and its name but ignores clicks', () => {
    const onClick = vi.fn();
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    const form = (isLoading: boolean) => (
      <form onSubmit={onSubmit}>
        <Button type="submit" isLoading={isLoading} onClick={onClick}>
          Save
        </Button>
      </form>
    );
    const { rerender } = render(form(false));
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Save' });
    button.focus();

    rerender(form(true));
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button);
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.getAttribute('aria-busy')).toBe('true');
    screen.getByRole('button', { name: 'Save' });

    rerender(form(false));
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
    expect(button.hasAttribute('aria-disabled')).toBe(false);
  });

  test('a disabled button ignores clicks', () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Save
      </Button>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onClick).not.toHaveBeenCalled();
  });

  test('gives its look to a link, which stays a link', () => {
    render(
      <Button asChild variant="outline">
        <a href="/status">Status</a>
      </Button>,
    );
    const link = screen.getByRole('link', { name: 'Status' });
    expect(link.className).toBe(buttonVariants({ variant: 'outline' }));
    expect(screen.queryByRole('button')).toBeNull();
  });
});

test('labels name controls and can be clicked', () => {
  render(
    <>
      <Checkbox id="terms" />
      <Label htmlFor="terms">Accept</Label>
      <Switch id="alerts" />
      <Label htmlFor="alerts">Alerts</Label>
    </>,
  );
  fireEvent.click(screen.getByText('Accept'));
  expect(screen.getByRole('checkbox', { name: 'Accept' }).ariaChecked).toBe('true');
  fireEvent.click(screen.getByText('Alerts'));
  expect(screen.getByRole('switch', { name: 'Alerts' }).ariaChecked).toBe('true');
});

test('progress tells screen readers its value', () => {
  render(<Progress value={40} aria-label="Import" />);
  const bar = screen.getByRole('progressbar', { name: 'Import' });
  expect(bar.getAttribute('aria-valuenow')).toBe('40');
});

describe('Dialog', () => {
  function open() {
    render(
      <Dialog>
        <DialogTrigger>Edit</DialogTrigger>
        <DialogContent>
          <DialogTitle>Edit host</DialogTitle>
          <DialogDescription>Change the name.</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    const trigger = screen.getByRole('button', { name: 'Edit' });
    trigger.focus();
    fireEvent.click(trigger);
    return trigger;
  }

  test('has a name and a description, and takes the focus', () => {
    open();
    const dialog = screen.getByRole('dialog', { name: 'Edit host' });
    const description = document.getElementById(dialog.getAttribute('aria-describedby') ?? '');
    expect(description?.textContent).toBe('Change the name.');
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  test.each([
    ['Escape', () => fireEvent.keyDown(document.activeElement!, { key: 'Escape' })],
    ['the close button', () => fireEvent.click(screen.getByRole('button', { name: 'Close' }))],
  ])('closes with %s and returns the focus', async (_name, close) => {
    const trigger = open();
    close();
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });
});

test('an alert dialog starts at the safe choice and runs the action only once chosen', () => {
  const onDelete = vi.fn();
  render(
    <AlertDialog>
      <AlertDialogTrigger>Delete</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>Delete host?</AlertDialogTitle>
        <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <AlertDialogAction onClick={onDelete}>Delete host</AlertDialogAction>
      </AlertDialogContent>
    </AlertDialog>,
  );
  const open = () => fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

  open();
  screen.getByRole('alertdialog', { name: 'Delete host?' });
  const cancel = screen.getByRole('button', { name: 'Cancel' });
  expect(document.activeElement).toBe(cancel);
  fireEvent.click(cancel);
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(onDelete).not.toHaveBeenCalled();

  open();
  fireEvent.click(screen.getByRole('button', { name: 'Delete host' }));
  expect(onDelete).toHaveBeenCalledOnce();
  expect(screen.queryByRole('alertdialog')).toBeNull();
});
