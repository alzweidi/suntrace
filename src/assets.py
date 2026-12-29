"""render one local copy of each vector icon, with ids separate from form controls."""


def with_icons(page, icons):
    sprite = (
        icons.decode()
        # keep imported symbols separate from controls such as the search input.
        .replace('<symbol id="', '<symbol id="suntrace-icon-').replace(
            "<svg ", '<svg aria-hidden="true" width="0" height="0" style="position:absolute" ', 1
        )
    )
    return page.replace("<body>", "<body>" + sprite, 1).replace("icons.svg#", "#suntrace-icon-")
