import { Trash2, RotateCcw } from 'lucide-react';

const daysLeft = (deletedAt) => Math.max(0, 30 - Math.floor((Date.now() - new Date(`${deletedAt}T00:00:00`)) / 86400000));

export default function TrashPage({ habits, onRestore, onDelete, onEmpty }) {
  return (
    <div className="content-panel">
      <div className="section-header">
        <div>
          <h2>Trash</h2>
          <p>Restore a habit, or delete it for good.</p>
        </div>
        {habits.length > 0 && (
          <button type="button" className="goal-toggle danger-action" onClick={onEmpty}>Empty Trash</button>
        )}
      </div>

      {habits.length === 0 ? (
        <div className="trash-empty">
          <Trash2 aria-hidden="true" />
          <p>Trash is empty. Habits you remove will show up here.</p>
        </div>
      ) : (
        <ul className="trash-list">
          {habits.map((habit) => (
            <li key={habit.id}>
              <div className="trash-name">
                <strong>{habit.name}</strong>
                <small>{habit.deletedAt ? `${daysLeft(habit.deletedAt)} days left` : 'Cut in Weekly Cut, kept until you delete it'}</small>
              </div>
              <button type="button" className="goal-toggle" onClick={() => onRestore(habit.id)}>
                <RotateCcw className="trash-icon" />
                <span>Restore</span>
              </button>
              <button type="button" className="goal-toggle danger-action" onClick={() => onDelete(habit)}>Delete forever</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
