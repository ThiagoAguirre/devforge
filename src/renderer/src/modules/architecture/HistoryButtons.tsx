import { Icon } from '../../components/Icon'

interface HistoryButtonsProps {
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
}

export function HistoryButtons(props: HistoryButtonsProps): React.JSX.Element {
  return (
    <>
      <button
        className="icon-button"
        aria-label="Desfazer"
        title="Desfazer (Ctrl+Z)"
        disabled={!props.canUndo}
        onClick={props.undo}
      >
        <Icon name="undo" size={17} />
      </button>
      <button
        className="icon-button"
        aria-label="Refazer"
        title="Refazer (Ctrl+Y)"
        disabled={!props.canRedo}
        onClick={props.redo}
      >
        <Icon name="redo" size={17} />
      </button>
    </>
  )
}
