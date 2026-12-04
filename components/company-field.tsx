import type { CompanyChoice } from "@/lib/company-read";

export function CompanyField({
  id,
  companies,
  value,
}: {
  id: string;
  companies: CompanyChoice[];
  value: string;
}) {
  return (
    <label className="field-label" htmlFor={id}>
      Company
      <select id={id} className="select" name="company" defaultValue={value}>
        <option value="">All companies</option>
        <optgroup label="Operators sharing PHMSA safety programs">
          {companies.map((company) => (
            <option key={company.slug} value={company.slug}>
              {company.display_name}
            </option>
          ))}
        </optgroup>
      </select>
    </label>
  );
}
