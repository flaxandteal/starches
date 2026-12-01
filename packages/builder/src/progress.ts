let showBars = false;

export function enableProgress() {
  showBars = true;
}

const display = {
  log(message: string) {
    console.log(message);
  },

  progress(_id: string, label: string, current: number, total: number) {
    if (showBars) {
      process.stdout.write(`\r${label}: ${current}/${total}${current >= total ? '\n' : ''}`);
    } else if (current === 0) {
      console.log(`Starting: ${label}`);
    } else if (current >= total) {
      console.log(`Completed: ${label} (${total} items)`);
    }
  },

  finish() {
    console.log('✓ All tasks complete');
  },
};

export function getProgressDisplay() {
  return display;
}
