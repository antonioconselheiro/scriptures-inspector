import { TranslationEditorComponent } from './translation-editor-component';

describe('immediate book saves', () => {
  it('saves again after an in-progress save so later imports are persisted', async () => {
    const editor: {
      activeSave: Promise<void> | null;
      saveCurrentPageImmediately: () => Promise<void>;
      saveProjectFilesImmediately: () => Promise<void>;
    } = Object.create(TranslationEditorComponent.prototype);
    editor.activeSave = null;
    let finishFirst!: () => void;
    const firstSave = new Promise<void>(resolve => { finishFirst = resolve; });
    const save = spyOn(editor, 'saveProjectFilesImmediately').and.returnValues(firstSave, Promise.resolve());
    const first = editor.saveCurrentPageImmediately();
    const second = editor.saveCurrentPageImmediately();
    expect(save).toHaveBeenCalledTimes(1);
    finishFirst();
    await Promise.all([first, second]);
    expect(save).toHaveBeenCalledTimes(2);
  });
});
