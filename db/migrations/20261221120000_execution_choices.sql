-- Execution choices: a document can hold alternative signing blocks for one
-- signer (a company signing by one director, by two directors, or a person
-- signing with a witness), of which only one applies. The fields of one
-- choice share an `execution_choice_id`; `execution_option` names the block
-- each field belongs to. The signer picks one block when signing: its fields
-- are filled in as usual, and the fields of the other blocks are marked
-- `not_applicable` and stamped "N/A" on the signed document.

alter table public.fields
  add column if not exists execution_choice_id text,
  add column if not exists execution_option text,
  add column if not exists not_applicable boolean not null default false;

alter table public.fields
  drop constraint if exists fields_execution_option_with_choice;

alter table public.fields
  add constraint fields_execution_option_with_choice check (
    (execution_choice_id is null) = (execution_option is null)
    and (
      execution_choice_id is null
      or char_length(execution_choice_id) between 1 and 64
    )
    and (
      execution_option is null
      or char_length(execution_option) between 1 and 80
    )
  );

alter table public.fields
  drop constraint if exists fields_not_applicable_only_in_execution_choices;

-- Only a field of a block the signer did not choose is not applicable, and
-- such a field holds no answer.
alter table public.fields
  add constraint fields_not_applicable_only_in_execution_choices check (
    not not_applicable
    or (
      execution_choice_id is not null
      and value is null
      and image_key is null
      and input_method is null
      and checked is null
    )
  );

create index if not exists fields_envelope_execution_choice_idx
  on public.fields(envelope_id, execution_choice_id)
  where execution_choice_id is not null;
