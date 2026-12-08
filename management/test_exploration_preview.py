import unittest,tempfile
from pathlib import Path
from unittest.mock import patch
import server

class ExplorationAccess(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name)
  (self.root/'30-work').mkdir();(self.root/'30-work'/'study.html').write_text('<html>study</html>')
  self.batch={'id':'T014_探索','retained':'30-work/study.html'}
  self.root_patch=patch.object(server,'ROOT',self.root);self.root_patch.start()
  self.read_patch=patch.object(server,'read',return_value=({'batches':[self.batch],'versions':[]},'etag'));self.read_patch.start()
 def tearDown(self):
  self.read_patch.stop();self.root_patch.stop();self.tmp.cleanup()
 def test_registered_batch_html_works_without_formal_version(self):
  self.assertEqual(server.exploration_file('T014_探索'),self.root/'30-work/study.html')
 def test_unknown_batch_is_not_opened(self):
  with self.assertRaises(FileNotFoundError):server.exploration_file('T999')
 def test_invalid_id_is_not_a_path(self):
  with self.assertRaises(ValueError):server.exploration_file('../30-work/study.html')
 def test_cannot_open_management_file(self):
  self.batch['retained']='management/index.html'
  with self.assertRaises(PermissionError):server.exploration_file('T014_探索')
 def test_cannot_open_hidden_file(self):
  self.batch['retained']='30-work/.private.html'
  with self.assertRaises(PermissionError):server.exploration_file('T014_探索')
 def test_cannot_traverse_or_follow_symlink(self):
  self.batch['retained']='30-work/../30-work/study.html'
  with self.assertRaises((ValueError,PermissionError)):server.exploration_file('T014_探索')
  (self.root/'30-work'/'link.html').symlink_to(self.root/'30-work'/'study.html')
  self.batch['retained']='30-work/link.html'
  with self.assertRaises((ValueError,PermissionError)):server.exploration_file('T014_探索')
 def test_non_html_is_not_served(self):
  self.batch['retained']='30-work/study.blend'
  with self.assertRaises(FileNotFoundError):server.exploration_file('T014_探索')

if __name__=='__main__':unittest.main()
