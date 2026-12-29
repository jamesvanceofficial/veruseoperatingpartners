-- Stage 63: a new proposal starts only with platforms whose picture is clean.
-- etrax (its only picture shows a sync error) and VERUS Trading (mostly hidden,
-- no trades) stay selectable on the proposal form.
alter table public.proposals alter column platforms set default '{rbl-safety}';
