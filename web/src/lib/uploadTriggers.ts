type Picker = () => void;

let filePicker: Picker | null = null;
let folderPicker: Picker | null = null;

export function registerPickers(files: Picker | null, folder: Picker | null) {
  filePicker = files;
  folderPicker = folder;
}

export function pickFiles() {
  filePicker?.();
}

export function pickFolder() {
  folderPicker?.();
}
