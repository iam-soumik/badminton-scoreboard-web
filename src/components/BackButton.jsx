import UiIcon from "./UiIcon";

export default function BackButton({ onClick }) {
  return (
    <button type="button" className="back-btn" aria-label="Back to main menu" onClick={onClick}>
      <UiIcon name="back" />
      <span>Back</span>
    </button>
  );
}
