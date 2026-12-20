# WardWatch

WardWatch is a proposed MERN app for tracking waste reports in Pune. A resident who reports an overflowing bin should be able to see whether the ward office has verified the issue and when the crew has cleared it.

**Status** — Planning. This repository does not yet contain a runnable app.

## First release

1. A resident selects a ward, chooses a waste category and describes the location.
2. The resident receives a report ID and can follow the report in **My reports**.
3. A municipal officer reviews pending reports for their ward, verifies a report and records the resolution.
4. The resident sees the updated status and resolution note after signing back in.

## Design and prior work

The proposed starting point is the reporting workflow in [waste-management-pune](https://github.com/omdapke01/waste-management-pune). The existing project includes a map, image analysis and risk prediction. WardWatch will use manual categories so that submitting a report only requires the React client, a Node.js and Express API, and MongoDB with Mongoose.

The API will assign resident accounts at signup. Officer access will be provisioned separately. Each report will store its owner, ward, category, description and status history.

## Verification plan

- Submit a valid report, reload the page and confirm the saved details match.
- Reject empty descriptions and unknown wards without inserting a report.
- Check that a second resident cannot read or update the first resident's report.
- Check that only an officer for the assigned ward can move a report from pending to verified to resolved.
- Confirm that a failed save leaves the draft available for retry.
