export function YearField({ id, years, value }: { id: string; years: number[]; value: string }) {
  const selected = Number(value);
  const options = value && Number.isInteger(selected) && !years.includes(selected) ? [selected, ...years] : years;

  return (
    <label className="field-label" htmlFor={id}>
      Year
      <select id={id} className="select" name="year" defaultValue={value}>
        <option value="">All years</option>
        {options.map((year) => (
          <option key={year} value={year}>
            {year}
          </option>
        ))}
      </select>
    </label>
  );
}
