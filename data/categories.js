/* The eight answer choices. Intent-based labels (mis/dis/malinformation) are deliberately excluded.
   Each one's Control Panel icon is images/disorder-icons/<id>.png. */
window.Credible.categories = [
  { id: 'satire',        name: 'Satire or parody',        def: 'Humor or parody with no intent to cause harm, but it could fool someone who takes it literally.' },
  { id: 'false-connection', name: 'False connection',     def: 'Headlines, visuals or captions that do not support what the content actually shows.' },
  { id: 'misleading',    name: 'Misleading content',      def: 'Real information framed deceptively, such as selective quotes, cropped data or slanted presentation.' },
  { id: 'false-context', name: 'False context',           def: 'Genuine content shared with false contextual information, such as the wrong date, place or event.' },
  { id: 'imposter',      name: 'Imposter content',        def: 'Content that impersonates genuine sources, people or organizations.' },
  { id: 'manipulated',   name: 'Manipulated content',     def: 'Genuine content that has been altered or edited to deceive, such as a doctored photo or video.' },
  { id: 'fabricated',    name: 'Fabricated content',      def: 'Content that is completely made up and designed to deceive or do harm.' },
  { id: 'none',          name: 'No information disorder identified', def: 'The post is accurately presented. Its claim, media and context hold up under checking.' }
];
