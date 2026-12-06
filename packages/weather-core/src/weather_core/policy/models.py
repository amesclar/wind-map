"""The model catalogue type and its horizon helpers (SCRUM-115, shared since SCRUM-692).

Only the type and the maths move. The selectable list, the aliases and wind-map's metadata table
stay in that application, which builds a `ModelCatalogue` from them: a new model or a retuned
horizon is an application edit, not a package release.
"""

from collections.abc import Mapping
from dataclasses import dataclass


@dataclass(frozen=True)
class ModelMetadata:
    """One model's cadence and horizon."""

    update_hours: int
    update_cycles_utc: tuple[int, ...]
    horizon_hours: int


class ModelCatalogue:
    """The models an application offers, with the default it falls back to for an unknown id."""

    def __init__(self, metadata: Mapping[str, ModelMetadata], default_model: str):
        if not metadata:
            raise ValueError("a model catalogue needs at least one model")
        if default_model not in metadata:
            raise ValueError(f"the default model {default_model!r} is not in the catalogue")
        self._metadata = dict(metadata)
        self.default_model = default_model

    def metadata(self, model: str) -> ModelMetadata:
        """Metadata for `model`; an unknown id gets the default model's entry."""
        return self._metadata.get(model, self._metadata[self.default_model])

    def horizon_hours(self, model: str) -> int:
        return int(self.metadata(model).horizon_hours)

    def horizon_days(self, model: str) -> int:
        """Whole days needed to cover the model's horizon (Open-Meteo caps a request at 16)."""
        return min(16, -(-self.horizon_hours(model) // 24))

    def models(self) -> tuple[str, ...]:
        """Every model id, in the order the application declared them."""
        return tuple(self._metadata)
