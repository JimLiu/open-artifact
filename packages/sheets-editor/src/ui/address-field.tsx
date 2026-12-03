import * as React from 'react';
import { Menu } from '../kit/menu.tsx';
import { ToolbarMenu } from './format-toolbar.tsx';
import { Button } from '../kit/button.tsx';
import { MENU_CARETS } from './menu-trigger.tsx';
import { namedRangeMessages } from '../messages/named-ranges.ts';
import { useCoarsePointerMedia } from '../app/media-queries.ts';
import { Tooltip } from '../kit/tooltip.tsx';
import { IS_ANDROID_SHEET_BROWSER } from '../agent/changes-by-agent-marks.tsx';
import { IS_MAC_SAFARI } from '../grid/cell-drawing-values.ts';
import { whenBlurredToNothingChecked } from '../grid/focus-left.ts';
import { LiveAnnouncer } from './live-announcer.tsx';
import { translateMessage } from '../i18n/messages.ts';
import type { GoToTypedResult, SheetController } from '../state/controller.ts';
import type { NamedRangeRead } from '../model/workbook.ts';
import type { ToolbarPopupFocusAsked } from './format-toolbar.tsx';
import type { MenuOpenChange } from './sheet-tabs/add-sheet.tsx';

type StoreOfAddressField = Pick<SheetController, 'onceEventsAreFinished' | 'goToCellsTyped' | 'getView'>;
/** Goes to what was typed once the events already asked for are done, if the field is still on the same edit then. */
export function goToAddressAfterEvents(
  address: string,
  store: Pick<SheetController, 'onceEventsAreFinished' | 'goToCellsTyped'>,
  isCurrent: () => boolean,
  onResult: (result: GoToTypedResult) => void,
): void {
  store.onceEventsAreFinished(() => {
    if (isCurrent()) onResult(store.goToCellsTyped(address));
  });
}
interface NamedRangeMenuProps {
  /** Opens the named ranges pane: to name the selection when `true`, to manage them when `false`; `null` while the sheet is view-only. */
  onPaneAsked: ((isNaming: boolean) => void) | null;
  onMenuOpenChange: MenuOpenChange;
  whatHasCaretAfter: ToolbarPopupFocusAsked['whatHasCaretAfter'];
}
interface NamedRangePickerProps extends NamedRangeMenuProps {
  box: React.RefObject<HTMLElement | null>;
  namedRanges: readonly NamedRangeRead[];
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
  isDisabled: boolean;
  onPicked: (name: string) => void;
}
export function NamedRangePicker({
  box,
  namedRanges,
  isOpen,
  setIsOpen,
  isDisabled: disabled,
  onPicked,
  onPaneAsked,
  onMenuOpenChange,
  whatHasCaretAfter,
}: NamedRangePickerProps) {
  let triggerRef = React.useRef<HTMLButtonElement>(null);
  let rangePickedRef = React.useRef(false);
  let menuItems = React.useMemo(
    () =>
      namedRanges.map(({ namedRangeId, namedRange: { name }, address }) =>
        <Menu.Item key={namedRangeId} labelDir="auto" hint={address} hintDir="auto" onClick={() => {
              rangePickedRef.current = true;
              onPicked(name);
            }}>{name}</Menu.Item>,
      ),
    [namedRanges, onPicked],
  );
  return <ToolbarMenu isOpen={isOpen} button={<Menu.Trigger disabled={disabled} render={<Button ref={triggerRef} variant="ghost" iconOnly icon={MENU_CARETS.toolbar} aria-label={namedRangeMessages.namedRanges()} disabled={disabled} />} />} tooltip={namedRangeMessages.namedRanges()} onOpenChange={(isMenuOpen, event) => {
      if (isMenuOpen) rangePickedRef.current = false;
      setIsOpen(isMenuOpen);
      onMenuOpenChange(isMenuOpen, event);
    }} whatHasCaretAfter={whatHasCaretAfter} opensListUnderCell={() => rangePickedRef.current} toolbar={triggerRef} side="bottom" placedBy={{
      align: 'start',
      anchor: box,
    }}>{menuItems.length > 0 &&
        <Menu.Group aria-label={namedRangeMessages.namedRanges()}>{menuItems}</Menu.Group>}{menuItems.length > 0 && onPaneAsked !== null && <Menu.Separator />}{onPaneAsked !== null &&
        <Menu.Item onClick={() => onPaneAsked(true)}>{namedRangeMessages.nameThisRange()}</Menu.Item>}{menuItems.length > 0 &&
        onPaneAsked !== null &&
        <Menu.Item onClick={() => onPaneAsked(false)}>{namedRangeMessages.manage()}</Menu.Item>}</ToolbarMenu>;
}
export interface AddressFieldProps extends NamedRangeMenuProps {
  /** The address of the selection, or the columns it covers in a connected table. */
  address: string;
  /** The name of a named range that is exactly the selection, shown in place of its address. */
  nameOfSelection: string | null;
  namedRanges: readonly NamedRangeRead[];
  store: StoreOfAddressField;
  isUnfinishedFormulaOpen: boolean;
  leaveEntry: () => void;
  giveKeyboardToSheet: () => void;
  hasKeyBroughtKeyboard: (relatedTarget: EventTarget | null) => boolean;
}
/** The field left of the formula bar that shows where the selection is, and goes to an address or a named range typed into it. */
export function AddressField({
  address,
  nameOfSelection,
  namedRanges,
  store,
  isUnfinishedFormulaOpen,
  leaveEntry,
  giveKeyboardToSheet,
  hasKeyBroughtKeyboard,
  ...menuProps
}: AddressFieldProps) {
  let boxRef = React.useRef<HTMLSpanElement>(null);
  let inputRef = React.useRef<HTMLInputElement>(null);
  let [draft, setDraft] = React.useState<string | null>(null);
  let [addressAtFocus, setAddressAtFocus] = React.useState<string | null>(null);
  let [errorNotice, setErrorNotice] = React.useState({
    isSo: false,
    times: 0,
  });
  let [tooltipOpen, setTooltipOpen] = React.useState(false);
  let [focusedByKeyboard, setFocusedByKeyboard] = React.useState(false);
  let coarsePointer = useCoarsePointerMedia();
  let pointerFocusedRef = React.useRef(false);
  let focusFromPointer = () => {
    pointerFocusedRef.current = true;
    inputRef.current?.focus();
    pointerFocusedRef.current = false;
  };
  let errorMessageId = React.useId();
  let displayedAddress = draft ?? addressAtFocus ?? nameOfSelection ?? address;
  let words = errorNotice.isSo ? addressNotFoundWords() : null;
  let clearError = () =>
    setErrorNotice(({ times }) => ({
      isSo: false,
      times,
    }));
  let inputHasFocus = React.useCallback(() => {
    let documentNode = inputRef.current?.ownerDocument;
    return documentNode !== undefined && documentNode.activeElement === inputRef.current && documentNode.hasFocus();
  }, []);
  let resetField = React.useCallback(() => {
    setTooltipOpen(false);
    setFocusedByKeyboard(false);
    setAddressAtFocus(null);
    setDraft(null);
    setErrorNotice(({ times }) => ({
      isSo: false,
      times,
    }));
  }, []);
  let [checkFocusAfterBlur, setCheckFocusAfterBlur] = React.useState(false);
  let handleDocumentFocus = React.useEffectEvent(({ target }: FocusEvent) => {
    setCheckFocusAfterBlur(false);
    if (target !== inputRef.current) resetField();
  });
  React.useEffect(() => {
    let documentNode = checkFocusAfterBlur ? inputRef.current?.ownerDocument : undefined;
    documentNode?.addEventListener('focusin', handleDocumentFocus);
    return () => documentNode?.removeEventListener('focusin', handleDocumentFocus);
  }, [checkFocusAfterBlur]);
  let returnToGrid = React.useCallback(() => {
    let hadFocus = inputHasFocus();
    resetField();
    if (hadFocus) giveKeyboardToSheet();
  }, [inputHasFocus, resetField, giveKeyboardToSheet]);
  let editRevisionRef = React.useRef(0);
  let replaceOnFirstInputRef = React.useRef(false);
  let replaceOnFirstInput = React.useEffectEvent((event: InputEvent) => {
    let current = inputRef.current;
    if (current === null || !replaceOnFirstInputRef.current || !event.inputType.startsWith('insert')) return;
    replaceOnFirstInputRef.current = false;
    if (current.selectionStart !== current.value.length) return;
    if (event.data === null || !event.cancelable) return;
    event.preventDefault();
    editRevisionRef.current += 1;
    setDraft(event.data.replaceAll(/[\r\n]/g, '').slice(0, MAX_ADDRESS_FIELD_LENGTH));
    clearError();
  });
  React.useEffect(() => {
    let current = inputRef.current;
    current?.addEventListener('beforeinput', replaceOnFirstInput);
    return () => current?.removeEventListener('beforeinput', replaceOnFirstInput);
  }, []);
  let onPicked = React.useCallback(
    (name: string) => {
      leaveEntry();
      let revision = editRevisionRef.current;
      goToAddressAfterEvents(name, store, () => editRevisionRef.current === revision, returnToGrid);
    },
    [leaveEntry, store, returnToGrid],
  );
  let submitAddress = (typed: string) => {
    let revision = editRevisionRef.current;
    goToAddressAfterEvents(
      typed,
      store,
      () => inputHasFocus() && editRevisionRef.current === revision,
      (result) => {
        if (result === 'namesNoCells') {
          setErrorNotice(({ times }) => ({ isSo: true, times: times + 1 }));
          return;
        }
        if (result === 'gone' || store.getView().mode.kind === 'editing') returnToGrid();
      },
    );
  };
  let selectWhenFocused = (input: HTMLInputElement) => {
    let revision = editRevisionRef.current;
    setTimeout(() => {
      let isAllSelected = input.selectionStart === 0 && input.selectionEnd === input.value.length;
      if (inputHasFocus() && editRevisionRef.current === revision && !isAllSelected) input.select();
    });
  };
  let [isOpen, setIsOpen] = React.useState(false);
  let showRangeMenu = namedRanges.length > 0 || menuProps.onPaneAsked !== null;
  return <span ref={boxRef} className="sheet-address-box" data-has-arrow={showRangeMenu || undefined} data-is-focus-by-key={focusedByKeyboard || undefined}><Tooltip content={words ?? addressFieldLabel()} side="bottom" multiline={words !== null} open={words !== null ||
          (tooltipOpen && (addressAtFocus === null || (focusedByKeyboard && draft === null))) ||
          (coarsePointer && !isOpen && addressAtFocus !== null && draft === null)} onOpenChange={setTooltipOpen}><input ref={inputRef} className="sheet-address-field" aria-label={addressFieldLabel()} title={IS_ANDROID_SHEET_BROWSER && displayedAddress !== '' ? addressFieldLabel() : undefined} {...{
            [ADDRESS_FIELD_ATTRIBUTE]: '',
          }} aria-invalid={words !== null} aria-describedby={words === null ? undefined : errorMessageId} spellCheck={false} autoComplete="off" autoCorrect="off" autoCapitalize="characters" enterKeyHint="go" maxLength={MAX_ADDRESS_FIELD_LENGTH} placeholder={draft === null ? undefined : ADDRESS_FIELD_EXAMPLE} value={displayedAddress} onChange={({ target }) => {
            replaceOnFirstInputRef.current = false;
            editRevisionRef.current += 1;
            setDraft(target.value);
            clearError();
          }} onFocus={({ currentTarget, relatedTarget }) => {
            editRevisionRef.current += 1;
            setFocusedByKeyboard(!pointerFocusedRef.current && hasKeyBroughtKeyboard(relatedTarget));
            if (draft === null) setAddressAtFocus(currentTarget.value);
            if (draft === null && (pointerFocusedRef.current || !IS_MAC_SAFARI)) currentTarget.select();
            else if (draft === null) selectWhenFocused(currentTarget);
            replaceOnFirstInputRef.current = draft === null;
          }} onBlur={({ relatedTarget, currentTarget }) => {
            pointerFocusedRef.current = false;
            replaceOnFirstInputRef.current = false;
            if (relatedTarget !== null) return resetField();
            return whenBlurredToNothingChecked(currentTarget, (isWindowFocused) =>
              isWindowFocused || draft === null ? resetField() : setCheckFocusAfterBlur(true),
            );
          }} onMouseDown={(event) => {
            if (isUnfinishedFormulaOpen) return;
            event.stopPropagation();
            pointerFocusedRef.current = !inputHasFocus();
            if (inputHasFocus()) replaceOnFirstInputRef.current = false;
            if (inputHasFocus() && event.buttons !== 0) setFocusedByKeyboard(false);
          }} onMouseUp={(event) => {
            if (pointerFocusedRef.current) event.preventDefault();
            pointerFocusedRef.current = false;
          }} onClick={() => {
            if (!isUnfinishedFormulaOpen && !inputHasFocus()) focusFromPointer();
          }} onKeyDown={(event) => {
            if (isAddressKeyComposing(event.nativeEvent)) {
              event.stopPropagation();
              return;
            }
            if (event.ctrlKey || /^(?:Arrow|Home$|End$)/.test(event.key)) replaceOnFirstInputRef.current = false;
            if (isOpen && event.key === 'Escape') return;
            if (event.key !== 'F6' && event.key !== 'Tab') event.stopPropagation();
            if (event.repeat || (event.key !== 'Enter' && event.key !== 'Escape')) return;
            event.preventDefault();
            if (event.key === 'Enter' && draft !== null && draft.trim() !== '') submitAddress(draft);
            else returnToGrid();
          }} /></Tooltip>{showRangeMenu &&
        <NamedRangePicker {...menuProps} box={boxRef} namedRanges={namedRanges} isOpen={isOpen} setIsOpen={setIsOpen} isDisabled={isUnfinishedFormulaOpen} onPicked={onPicked} />}<LiveAnnouncer words={words} timesSaid={errorNotice.times} /><span id={errorMessageId} hidden>{words}</span></span>;
}
/** A key pressed while text is being composed, except Android's Enter that ends composing and should go to the address. */
export const isAddressKeyComposing = (
  { key, code, keyCode, isComposing }: Pick<KeyboardEvent, 'key' | 'code' | 'keyCode' | 'isComposing'>,
  isAndroid = IS_ANDROID_SHEET_BROWSER,
): boolean =>
  (isComposing || keyCode === 229) && !(isAndroid && key === 'Enter' && keyCode === 13 && code === '');
export const addressFieldLabel = () =>
  translateMessage({
    defaultMessage: 'Go to cell or range',
    id: 'RNY/XAvKSR',
  });
export const addressNotFoundWords = () =>
  translateMessage({
    defaultMessage: 'Can’t find those cells. Check the address, like B4 or A1:C9, or the name of the named range.',
    id: '67fGi0G2GT',
  });
export const MAX_ADDRESS_FIELD_LENGTH = 255;
export const ADDRESS_FIELD_EXAMPLE = 'B3:D6';
export const ADDRESS_FIELD_ATTRIBUTE = 'data-is-address-field';
export const isAddressField = (target: EventTarget | null): boolean => target instanceof Element && target.hasAttribute(ADDRESS_FIELD_ATTRIBUTE);
