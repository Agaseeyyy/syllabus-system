const { Router } = require("express");
const repositoryController = require("../controllers/repository.controller");

const router = Router();

router
  .route("/")
  .get(repositoryController.list)
  .patch(repositoryController.addToArchive);

router
  .route("/:id")
  .get(repositoryController.findById)
  .delete(repositoryController.destroy);

router.route("/:id/preview").get(repositoryController.preview);

router.route("/:id/export").get(repositoryController.exportRepository);

module.exports = router;
