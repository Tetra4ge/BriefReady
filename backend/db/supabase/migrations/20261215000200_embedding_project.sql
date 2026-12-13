-- Vectors belong to a project when they describe its text, so deleting the project deletes them.
alter table embedding add column project_id uuid references project (id) on delete cascade;
create index on embedding (project_id);

update embedding e set project_id = g.project_id
from (select g.id, s.project_id from segment g join source s on s.id = g.source_id) g
where e.entity_kind = 'segment' and e.entity_id = g.id;
update embedding e set project_id = i.project_id
from item i where e.entity_kind = 'item' and e.entity_id = i.id;
update embedding e set project_id = b.project_id
from brief_version b where e.entity_kind = 'brief' and e.entity_id = b.id;
