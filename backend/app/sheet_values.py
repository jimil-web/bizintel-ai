import re
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

MONEY = re.compile(r"[0-9]{1,9}(?:\.[0-9]{1,2})?")
UNITS = re.compile(r"[0-9]{1,9}")
ISO_DATE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")


@dataclass
class SheetRow:
    number: int
    values: dict[str, str | None]

    def text(self, column: str) -> str:
        value = self.values[column]
        if value is None:
            raise ValueError(f"Row {self.number}: fill in '{column}'.")
        return value

    def money(self, column: str) -> int:
        value = self.text(column)
        if not MONEY.fullmatch(value):
            raise ValueError(
                f"Row {self.number}: enter '{column}' as a non-negative amount "
                "with up to 2 decimal places and 9 digits before the decimal."
            )
        return int(Decimal(value) * 100)

    def whole_number(self, column: str) -> int:
        value = self.text(column)
        if not UNITS.fullmatch(value):
            raise ValueError(
                f"Row {self.number}: enter '{column}' as a non-negative whole number with up to 9 digits."
            )
        return int(value)

    def day(self, column: str) -> date:
        value = self.text(column)
        try:
            if not ISO_DATE.fullmatch(value):
                raise ValueError
            return date.fromisoformat(value)
        except ValueError as error:
            raise ValueError(f"Row {self.number}: enter a valid date in YYYY-MM-DD format for '{column}'.") from error

    def unique_id(self, column: str, seen: set[str]) -> str:
        value = self.text(column)
        key = value.casefold()
        if key in seen:
            raise ValueError(f"Row {self.number}: '{column}' must be unique.")
        seen.add(key)
        return value


def report_rows(
    columns: list[str],
    rows: list[tuple[int, list[str | None]]],
    required: tuple[str, ...],
    report_name: str,
):
    positions = {name.casefold(): index for index, name in enumerate(columns)}
    missing = [name for name in required if name not in positions]
    if missing:
        raise ValueError(f"Add these {report_name} columns: {', '.join(missing)}.")
    for number, row in rows:
        yield SheetRow(number, {column: row[positions[column]] for column in required})
