const categories = ['Habit', 'Hobby', 'Self-Development'];

export default function CategorySelect({ value, onChange }) {
  return (
    <fieldset className="category-select">
      <legend>Category</legend>
      <div className="category-track">
        {categories.map((category) => (
          <label key={category}>
            <input
              type="radio"
              name="habit-category"
              value={category}
              checked={value === category}
              onChange={() => onChange(category)}
            />
            <span>{category}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
